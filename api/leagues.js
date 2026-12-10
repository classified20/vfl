import { randomBytes } from 'node:crypto';
import { requireUser, sb, respond, readJson, requireSameOrigin } from '../lib/vercel-handler-compat.js';

const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function makeCode() {
  return Array.from(randomBytes(7), byte => alphabet[byte % alphabet.length]).join('');
}
function displayName(value, user) {
  const fallback = user.user_metadata?.display_name || user.email?.split('@')[0] || 'Manager';
  return String(value || fallback).trim().replace(/\s+/g, ' ').slice(0, 40) || 'Manager';
}
async function saveProfile(user, name) {
  await sb('/rest/v1/fantasy_manager_profiles?on_conflict=user_id', {
    method: 'POST', body: [{ user_id: user.id, display_name: name, updated_at: new Date().toISOString() }],
    headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
  });
}
function standingsFor(members, squads, stats, fixtures, playerRows) {
  const matches = fixtures.map(f => ({ ...f, gameweek: Number(f.gameweek) || 1 }));
  const live = matches.filter(f => f.status === 'live').map(f => f.gameweek);
  const done = matches.filter(f => f.status === 'finished').map(f => f.gameweek);
  const upcoming = matches.filter(f => f.status === 'upcoming').map(f => f.gameweek);
  const currentWeek = live.length ? Math.max(...live) : done.length ? Math.max(...done) : upcoming.length ? Math.min(...upcoming) : 1;
  const positions = new Map(playerRows.map(player => [player.id, player.position]));
  const statsByWeek = new Map();
  for (const row of stats) {
    const week = Number(matches.find(f => f.id === row.fixture_id)?.gameweek) || 1;
    const key = `${week}:${row.player_id}`;
    const score = statsByWeek.get(key) || { points: 0, minutes: 0 };
    score.points += Number(row.points) || 0;
    score.minutes += Number(row.minutes_played) || 0;
    statsByWeek.set(key, score);
  }
  const fixturesByWeek = new Map();
  for (const fixture of matches) fixturesByWeek.set(fixture.gameweek, [...(fixturesByWeek.get(fixture.gameweek) || []), fixture]);
  const scoreWeek = (squad, week) => {
    const point = id => statsByWeek.get(`${week}:${id}`)?.points || 0;
    const minutes = id => statsByWeek.get(`${week}:${id}`)?.minutes || 0;
    let starters = Object.values(squad.lineup || {}).filter(id => typeof id === 'string');
    const weekFixtures = fixturesByWeek.get(week) || [];
    if (weekFixtures.length && weekFixtures.every(f => f.status === 'finished')) {
      const bench = [...(squad.bench_ids || [])];
      let fieldSubs = 0;
      for (const missing of starters.filter(id => minutes(id) === 0)) {
        const position = positions.get(missing);
        let replacementIndex = -1;
        if (position === 'GK') replacementIndex = bench.findIndex(id => positions.get(id) === 'GK' && minutes(id) > 0);
        else if (fieldSubs < 3) replacementIndex = bench.findIndex(id => {
          const subPosition = positions.get(id);
          if (!subPosition || subPosition === 'GK' || minutes(id) === 0) return false;
          const remaining = starters.filter(starter => starter !== missing).map(starter => positions.get(starter));
          remaining.push(subPosition);
          return remaining.filter(pos => pos === 'DEF').length >= 3 && remaining.filter(pos => pos === 'FWD').length >= 1;
        });
        if (replacementIndex >= 0) {
          const replacement = bench.splice(replacementIndex, 1)[0];
          starters = starters.filter(id => id !== missing);
          starters.push(replacement);
          if (position !== 'GK') fieldSubs++;
        }
      }
    }
    let total = starters.reduce((sum, id) => sum + point(id), 0);
    const captain = minutes(squad.captain_id) > 0 ? squad.captain_id : minutes(squad.vice_captain_id) > 0 ? squad.vice_captain_id : null;
    if (captain && starters.includes(captain)) total += point(captain) * (squad.chip === 'triple-captain' ? 2 : 1);
    if (squad.chip === 'bench-boost') for (const id of squad.bench_ids || []) total += point(id);
    return total - (Number(squad.transfer_penalty) || 0);
  };
  return members.map(member => {
    const managerSquads = squads.filter(squad => squad.user_id === member.user_id);
    const byWeek = managerSquads.map(squad => ({ gameweek: Number(squad.gameweek), points: scoreWeek(squad, Number(squad.gameweek)) }));
    return {
      user_id: member.user_id,
      name: member.manager?.display_name || `Manager ${member.user_id.slice(0, 5)}`,
      gameweek_points: byWeek.find(row => row.gameweek === currentWeek)?.points || 0,
      total_points: byWeek.reduce((sum, row) => sum + row.points, 0),
      is_current_user: member.is_current_user,
    };
  }).sort((a, b) => b.total_points - a.total_points || a.name.localeCompare(b.name)).map((member, index) => ({ ...member, rank: index + 1, current_gameweek: currentWeek }));
}

export default async function handler(req, res) {
  if (req.method === 'POST') { try { requireSameOrigin(req); } catch (error) { return respond(res, 403, { error: error.message }); } }
  if (!['GET', 'POST'].includes(req.method)) return respond(res, 405, { error: 'Method not allowed.' });
  try {
    const user = await requireUser(req, res);
    if (req.method === 'POST') {
      const body = await readJson(req);
      const name = displayName(body.manager_name, user);
      await saveProfile(user, name);
      if (body.action === 'create') {
        const leagueName = String(body.name || '').trim().replace(/\s+/g, ' ').slice(0, 50);
        if (leagueName.length < 2) return respond(res, 400, { error: 'Give your league a name (at least 2 characters).' });
        let league;
        for (let attempt = 0; attempt < 3; attempt++) {
          try {
            const rows = await sb('/rest/v1/fantasy_leagues?select=*', {
              method: 'POST', body: [{ name: leagueName, invite_code: makeCode(), owner_id: user.id }],
              headers: { Prefer: 'return=representation' },
            });
            league = rows?.[0];
            break;
          } catch (error) { if (attempt === 2) throw error; }
        }
        await sb('/rest/v1/fantasy_league_members', { method: 'POST', body: [{ league_id: league.id, user_id: user.id }], headers: { Prefer: 'resolution=ignore-duplicates,return=minimal' } });
        return respond(res, 201, { ok: true, league });
      }
      if (body.action === 'join') {
        const code = String(body.code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
        if (code.length < 6 || code.length > 10) return respond(res, 400, { error: 'Enter a valid invite code.' });
        const leagues = await sb(`/rest/v1/fantasy_leagues?invite_code=eq.${encodeURIComponent(code)}&select=id,name,invite_code,owner_id,created_at&limit=1`);
        if (!leagues?.length) return respond(res, 404, { error: 'No league was found for that invite code.' });
        await sb('/rest/v1/fantasy_league_members', { method: 'POST', body: [{ league_id: leagues[0].id, user_id: user.id }], headers: { Prefer: 'resolution=ignore-duplicates,return=minimal' } });
        return respond(res, 200, { ok: true, league: leagues[0] });
      }
      return respond(res, 400, { error: 'Choose create or join a league.' });
    }

    const memberships = await sb(`/rest/v1/fantasy_league_members?user_id=eq.${encodeURIComponent(user.id)}&select=league_id&order=joined_at.asc`);
    const leagueIds = [...new Set((memberships || []).map(row => row.league_id))];
    if (!leagueIds.length) return respond(res, 200, { leagues: [], current_user_id: user.id, current_gameweek: 1 });
    const inList = leagueIds.join(',');
    const leagues = await sb(`/rest/v1/fantasy_leagues?id=in.(${inList})&select=id,name,invite_code,owner_id,created_at`);
    const [allMembers, squads, fixtures, stats, playerRows] = await Promise.all([
      sb(`/rest/v1/fantasy_league_members?league_id=in.(${inList})&select=league_id,user_id,manager:fantasy_manager_profiles(display_name)&order=joined_at.asc`),
      sb(`/rest/v1/fantasy_squads?select=user_id,gameweek,player_ids,bench_ids,lineup,captain_id,vice_captain_id,formation,chip,transfer_penalty`),
      sb('/rest/v1/fixtures?select=id,gameweek,status'),
      sb('/rest/v1/player_match_stats?select=fixture_id,player_id,minutes_played,points'),
      sb('/rest/v1/players?select=id,position'),
    ]);
    const result = leagues.map(league => {
      const members = (allMembers || []).filter(member => member.league_id === league.id).map(member => ({ ...member, is_current_user: member.user_id === user.id }));
      return { ...league, standings: standingsFor(members, squads || [], stats || [], fixtures || [], playerRows || []) };
    });
    const currentGameweek = result.flatMap(league => league.standings).find(row => row.current_gameweek)?.current_gameweek || 1;
    return respond(res, 200, { leagues: result, current_user_id: user.id, current_gameweek: currentGameweek });
  } catch (error) { return respond(res, error.status || 500, { error: error.message || 'Unable to load friend leagues.' }); }
}
