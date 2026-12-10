import { requireUser, sb, respond, readJson, requireSameOrigin } from '../../lib/vercel-handler-compat.js';
import { getGameweekDeadline } from '../../lib/gameweek-deadline.js';

const limits = { GK: 2, DEF: 5, MID: 5, FWD: 3 };
const formations = { '3-4-3': { GK: 1, DEF: 3, MID: 4, FWD: 3 }, '4-3-3': { GK: 1, DEF: 4, MID: 3, FWD: 3 }, '4-4-2': { GK: 1, DEF: 4, MID: 4, FWD: 2 }, '3-5-2': { GK: 1, DEF: 3, MID: 5, FWD: 2 }, '4-5-1': { GK: 1, DEF: 4, MID: 5, FWD: 1 } };
const playerId = value => typeof value === 'string' && /^[a-z0-9][a-z0-9-]{0,63}$/i.test(value);

export default async function handler(req, res) {
  if (req.method !== 'POST') return respond(res, 405, { error: 'Method not allowed.' });
  try { requireSameOrigin(req); } catch (error) { return respond(res, 403, { error: error.message }); }
  try {
    const user = await requireUser(req, res);
    const body = await readJson(req);
    const gameweek = Number(body.gameweek);
    const ids = body.player_ids;
    const bench = body.bench_ids;
    const lineup = body.lineup;
    const formation = formations[body.formation];
    if (!Number.isInteger(gameweek) || gameweek < 1) return respond(res, 400, { error: 'The Gameweek is invalid.' });
    if (!Array.isArray(ids) || ids.length !== 15 || ids.some(id => !playerId(id)) || new Set(ids).size !== 15) return respond(res, 400, { error: 'A complete 15-player squad is required before joining league standings.' });
    if (!Array.isArray(bench) || bench.length !== 4 || bench.some(id => !playerId(id)) || new Set(bench).size !== 4) return respond(res, 400, { error: 'Your four bench players are incomplete.' });
    if (!formation || !lineup || typeof lineup !== 'object') return respond(res, 400, { error: 'Choose a valid formation and starting XI.' });
    const starters = Object.values(lineup);
    if (Object.keys(lineup).length !== 11 || starters.some(id => !playerId(id)) || new Set(starters).size !== 11 || starters.some(id => !ids.includes(id)) || bench.some(id => !ids.includes(id)) || starters.some(id => bench.includes(id)) || new Set([...starters, ...bench]).size !== 15) return respond(res, 400, { error: 'Your starting XI and bench must contain all 15 squad players exactly once.' });
    const expectedPositions = { GK: 0, DEF: 0, MID: 0, FWD: 0 };
    for (const [slot, id] of Object.entries(lineup)) {
      const match = /^(GK|DEF|MID|FWD)-(\d+)$/.exec(slot);
      if (!match || Number(match[2]) >= formation[match[1]]) return respond(res, 400, { error: 'The starting lineup does not match your formation.' });
      expectedPositions[match[1]]++;
    }
    if (Object.keys(expectedPositions).some(position => expectedPositions[position] !== formation[position])) return respond(res, 400, { error: 'Fill each position in the selected formation.' });
    if (!ids.includes(body.captain_id) || !ids.includes(body.vice_captain_id) || !starters.includes(body.captain_id) || !starters.includes(body.vice_captain_id) || body.captain_id === body.vice_captain_id) return respond(res, 400, { error: 'Set a different captain and vice-captain from your starting XI.' });
    if (body.chip && !['wildcard', 'free-hit', 'bench-boost', 'triple-captain'].includes(body.chip)) return respond(res, 400, { error: 'The selected chip is invalid.' });
    const players = await sb(`/rest/v1/players?id=in.(${ids.join(',')})&select=id,position,team_id,price`);
    if (players.length !== 15) return respond(res, 400, { error: 'Some selected players are no longer in the official player pool.' });
    const counts = { GK: 0, DEF: 0, MID: 0, FWD: 0 }, clubs = new Map();
    let price = 0;
    for (const player of players) {
      if (!(player.position in limits)) return respond(res, 400, { error: 'A selected player has an invalid position.' });
      counts[player.position]++;
      clubs.set(player.team_id, (clubs.get(player.team_id) || 0) + 1);
      price += Number(player.price) || 0;
    }
    if (Object.keys(limits).some(position => counts[position] !== limits[position])) return respond(res, 400, { error: 'Your squad must have 2 goalkeepers, 5 defenders, 5 midfielders, and 3 forwards.' });
    if ([...clubs.values()].some(count => count > 3)) return respond(res, 400, { error: 'You may choose no more than three players from one team.' });
    if (price > 100) return respond(res, 400, { error: 'Your squad exceeds the UGX 100.0m budget.' });
    for (const [slot, id] of Object.entries(lineup)) {
      const position = slot.split('-')[0], player = players.find(row => row.id === id);
      if (player.position !== position) return respond(res, 400, { error: 'A starting player is in the wrong position.' });
    }
    const fixtures = await sb(`/rest/v1/fixtures?gameweek=eq.${gameweek}&select=id,status,kickoff_at,gameweek`);
    const deadline = getGameweekDeadline(fixtures, gameweek);
    if (!deadline) return respond(res, 409, { error: 'This Gameweek has no scheduled fixture yet, so squads cannot be submitted.' });
    if (Date.now() >= Date.parse(deadline)) return respond(res, 409, { error: `Gameweek ${gameweek} is locked. Its deadline was ${deadline}.` });
    const liveWeeks = await sb('/rest/v1/fixtures?status=eq.live&select=gameweek');
    const finishedWeeks = await sb('/rest/v1/fixtures?status=eq.finished&select=gameweek');
    const upcomingWeeks = await sb('/rest/v1/fixtures?status=eq.upcoming&select=gameweek');
    const currentGameweek = liveWeeks.length ? Math.max(...liveWeeks.map(row => Number(row.gameweek) || 1)) : finishedWeeks.length ? Math.max(...finishedWeeks.map(row => Number(row.gameweek) || 1)) : upcomingWeeks.length ? Math.min(...upcomingWeeks.map(row => Number(row.gameweek) || 1)) : 1;
    if (gameweek !== currentGameweek) return respond(res, 409, { error: `Submit your squad for the current Gameweek (${currentGameweek}).` });
    const existing = await sb(`/rest/v1/fantasy_squads?user_id=eq.${encodeURIComponent(user.id)}&gameweek=eq.${gameweek}&select=chip&limit=1`);
    const chip = existing?.[0]?.chip || body.chip || null;
    const penalty = Number(body.transfer_penalty) || 0;
    if (!Number.isInteger(penalty) || penalty < 0 || penalty > 60) return respond(res, 400, { error: 'Transfer penalty is invalid.' });
    const name = String(body.manager_name || user.user_metadata?.display_name || user.email?.split('@')[0] || 'Manager').trim().replace(/\s+/g, ' ').slice(0, 40) || 'Manager';
    await sb('/rest/v1/fantasy_manager_profiles?on_conflict=user_id', { method: 'POST', body: [{ user_id: user.id, display_name: name, updated_at: new Date().toISOString() }], headers: { Prefer: 'resolution=merge-duplicates,return=minimal' } });
    const saved = await sb('/rest/v1/fantasy_squads?on_conflict=user_id,gameweek', {
      method: 'POST', body: [{ user_id: user.id, gameweek, player_ids: ids, bench_ids: bench, lineup, captain_id: body.captain_id, vice_captain_id: body.vice_captain_id, formation: body.formation, chip, transfer_penalty: penalty, updated_at: new Date().toISOString() }],
      headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
    });
    return respond(res, 200, { ok: true, gameweek, fixture_count: fixtures.length, squad: saved?.[0] });
  } catch (error) { return respond(res, error.status || 500, { error: error.message || 'Unable to submit your fantasy squad.' }); }
}
