import { getConfig, requireAdmin, sb, respond, readJson, requireSameOrigin } from '../../lib/vercel-handler-compat.js';
import { scoreFixture } from '../../lib/scoring.js';

const tables = { team: 'teams', player: 'players', fixture: 'fixtures', news: 'news' };
const cleanId = value => String(value || '').trim().toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-|-$/g, '').slice(0, 64);
async function saveMedia(image, folder, id) {
  if (!image?.data) return null;
  const mime = image.type;
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(mime)) throw Object.assign(new Error('Use a PNG, JPG or WebP image.'), { status: 400 });
  const bytes = Uint8Array.from(Buffer.from(image.data, 'base64'));
  if (bytes.byteLength > 5 * 1024 * 1024) throw Object.assign(new Error('Image must be 5 MB or smaller.'), { status: 413 });
  const ext = mime === 'image/jpeg' ? 'jpg' : mime.split('/')[1];
  const path = `${folder}/${id}.${ext}`;
  await sb(`/storage/v1/object/league-media/${path}`, { method: 'POST', body: bytes, headers: { 'Content-Type': mime, 'x-upsert': 'true' } });
  return path;
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return respond(res, 405, { error: 'Method not allowed.' });
  try { requireSameOrigin(req); } catch (error) { return respond(res, 403, { error: error.message }); }
  if (!getConfig()) return respond(res, 503, { error: 'Admin service is not configured.' });
  try {
    const user = await requireAdmin(req, res);
    const body = await readJson(req, 4.2 * 1024 * 1024);
    const { action } = body;
    if (action === 'publishTeamOfWeek') {
      const gameweek = Number(body.gameweek), ids = body.player_ids, formations = { '3-4-3': { GK: 1, DEF: 3, MID: 4, FWD: 3 }, '4-3-3': { GK: 1, DEF: 4, MID: 3, FWD: 3 }, '4-4-2': { GK: 1, DEF: 4, MID: 4, FWD: 2 }, '3-5-2': { GK: 1, DEF: 3, MID: 5, FWD: 2 }, '4-5-1': { GK: 1, DEF: 4, MID: 5, FWD: 1 } };
      const formation = formations[body.formation];
      if (!Number.isInteger(gameweek) || gameweek < 1 || !formation || !Array.isArray(ids) || ids.length !== 11 || ids.some(id => !/^[a-z0-9][a-z0-9-]{0,63}$/i.test(id)) || new Set(ids).size !== 11) return respond(res, 400, { error: 'Choose a Gameweek and a complete suggested Team of the Week.' });
      const selected = await sb(`/rest/v1/players?id=in.(${ids.join(',')})&select=id,name,position,team_id`);
      if (selected.length !== 11) return respond(res, 400, { error: 'Some Team of the Week players are no longer in the official roster.' });
      const positions = { GK: 0, DEF: 0, MID: 0, FWD: 0 }, clubs = new Map();
      selected.forEach(player => { positions[player.position]++; clubs.set(player.team_id, (clubs.get(player.team_id) || 0) + 1); });
      if (Object.keys(formation).some(position => positions[position] !== formation[position]) || [...clubs.values()].some(count => count > 3)) return respond(res, 400, { error: 'The Team of the Week must use the selected formation and no more than 3 players from one team.' });
      const fixtures = await sb(`/rest/v1/fixtures?gameweek=eq.${gameweek}&select=id`);
      if (!fixtures.length) return respond(res, 400, { error: 'There are no fixtures for this Gameweek yet.' });
      const fixtureIds = fixtures.map(fixture => fixture.id).filter(id => /^[a-z0-9][a-z0-9-]{0,63}$/i.test(id));
      const stats = await sb(`/rest/v1/player_match_stats?fixture_id=in.(${fixtureIds.join(',')})&player_id=in.(${ids.join(',')})&select=player_id,minutes_played,points`);
      const pointsByPlayer = new Map(), minutesByPlayer = new Map();
      stats.forEach(row => { pointsByPlayer.set(row.player_id, (pointsByPlayer.get(row.player_id) || 0) + (Number(row.points) || 0)); minutesByPlayer.set(row.player_id, (minutesByPlayer.get(row.player_id) || 0) + (Number(row.minutes_played) || 0)); });
      if (ids.some(id => !(minutesByPlayer.get(id) > 0))) return respond(res, 400, { error: 'Every Team of the Week player must have match stats showing they played.' });
      const totalPoints = ids.reduce((sum, id) => sum + (pointsByPlayer.get(id) || 0), 0);
      const saved = await sb('/rest/v1/team_of_week?on_conflict=gameweek', { method: 'POST', body: [{ gameweek, formation: body.formation, player_ids: ids, total_points: totalPoints, published_by: user.id, published_at: new Date().toISOString() }], headers: { Prefer: 'resolution=merge-duplicates,return=representation' } });
      return respond(res, 200, { ok: true, record: saved?.[0] });
    }
    if (action === 'upsertTeam') {
      const team = body.team || {};
      const id = cleanId(team.id || team.name);
      if (!id || !team.name || !team.short_name) return respond(res, 400, { error: 'Team name and short name are required.' });
      const existing = await sb(`/rest/v1/teams?id=eq.${encodeURIComponent(id)}&select=logo_path,coach_photo_path&limit=1`);
      let logo_path = team.logo_path || existing?.[0]?.logo_path || null;
      let coach_photo_path = team.coach_photo_path || existing?.[0]?.coach_photo_path || null;
      if (body.image?.data) {
        const mime = body.image.type;
        if (!['image/png', 'image/jpeg', 'image/webp'].includes(mime)) return respond(res, 400, { error: 'Use a PNG, JPG or WebP image.' });
        const bytes = Uint8Array.from(Buffer.from(body.image.data, 'base64'));
        if (bytes.byteLength > 5 * 1024 * 1024) return respond(res, 413, { error: 'Badge image must be 5 MB or smaller.' });
        const ext = mime === 'image/jpeg' ? 'jpg' : mime.split('/')[1];
        logo_path = `teams/${id}.${ext}`;
        await sb(`/storage/v1/object/team-logos/${logo_path}`, { method: 'POST', body: bytes, headers: { 'Content-Type': mime, 'x-upsert': 'true' } });
      }
      if (body.coach_image?.data) coach_photo_path = await saveMedia(body.coach_image, 'coaches', id) || coach_photo_path;
      const saved = await sb('/rest/v1/teams?on_conflict=id', { method: 'POST', body: [{ id, name: team.name.trim(), short_name: team.short_name.trim().toUpperCase(), primary_color: team.primary_color || '#581b34', secondary_color: team.secondary_color || '#efd493', logo_path, coach_name: String(team.coach_name || '').trim().slice(0, 80), coach_photo_path }], headers: { Prefer: 'resolution=merge-duplicates,return=representation' } });
      return respond(res, 200, { ok: true, record: saved?.[0] });
    }
    if (action === 'upsertPlayer') {
      const player = body.player || {}, id = cleanId(player.id || player.name);
      if (!id || !player.name || !player.team_id || !player.position) return respond(res, 400, { error: 'Player name, team and position are required.' });
      const shirt_number = player.shirt_number === '' || player.shirt_number == null ? null : Number(player.shirt_number);
      if (shirt_number !== null && (!Number.isInteger(shirt_number) || shirt_number < 0 || shirt_number > 99)) return respond(res, 400, { error: 'Shirt number must be a whole number from 0 to 99.' });
      const existing = await sb(`/rest/v1/players?id=eq.${encodeURIComponent(id)}&select=photo_path&limit=1`);
      const photo_path = await saveMedia(body.image, 'players', id) || existing?.[0]?.photo_path || null;
      const saved = await sb('/rest/v1/players?on_conflict=id', { method: 'POST', body: [{ id, name: player.name.trim(), team_id: player.team_id, position: player.position, shirt_number, price: Number(player.price) || 0, bio: String(player.bio || '').trim(), photo_path }], headers: { Prefer: 'resolution=merge-duplicates,return=representation' } });
      return respond(res, 200, { ok: true, record: saved?.[0] });
    }
    if (action === 'upsertJersey') {
      const team_id = String(body.team_id || '').trim();
      if (!team_id || !body.image?.data) return respond(res, 400, { error: 'Choose a team and upload its jersey picture.' });
      const jersey_path = await saveMedia(body.image, 'jerseys', cleanId(team_id));
      const saved = await sb(`/rest/v1/teams?id=eq.${encodeURIComponent(team_id)}`, { method: 'PATCH', body: { jersey_path }, headers: { Prefer: 'return=representation' } });
      return respond(res, 200, { ok: true, record: saved?.[0] });
    }
    if (action === 'upsertFixture') {
      const fixture = body.fixture || {}, id = cleanId(fixture.id || `${fixture.home_team_id}-${fixture.away_team_id}-${fixture.kickoff_at}`);
      if (!id || !fixture.home_team_id || !fixture.away_team_id || !fixture.kickoff_at) return respond(res, 400, { error: 'Choose both teams and a kickoff time.' });
      if (!['upcoming','live','finished','postponed'].includes(fixture.status || 'upcoming')) return respond(res, 400, { error: 'Choose a valid fixture status.' });
      const saved = await sb('/rest/v1/fixtures?on_conflict=id', { method: 'POST', body: [{ id, home_team_id: fixture.home_team_id, away_team_id: fixture.away_team_id, kickoff_at: fixture.kickoff_at, gameweek: Math.max(1, Number(fixture.gameweek) || 1), status: fixture.status || 'upcoming', home_score: fixture.home_score === '' ? null : Number(fixture.home_score), away_score: fixture.away_score === '' ? null : Number(fixture.away_score) }], headers: { Prefer: 'resolution=merge-duplicates,return=representation' } });
      return respond(res, 200, { ok: true, record: saved?.[0] });
    }
    if (action === 'upsertPlayerMatchStats') {
      const stats = body.stats || {};
      if (!stats.fixture_id || !stats.player_id) return respond(res, 400, { error: 'Choose a fixture and player.' });
      const numberFields = ['minutes_played','goals','assists','saves','penalty_saves','goals_conceded','defensive_contributions','yellow_cards','red_cards','penalties_missed','own_goals','bps'];
      const row = { fixture_id: String(stats.fixture_id), player_id: String(stats.player_id), clean_sheet: !!stats.clean_sheet, points: 0, updated_at: new Date().toISOString() };
      for (const field of numberFields) {
        const value = Number(stats[field] || 0);
        if (!Number.isInteger(value) || value < 0) return respond(res, 400, { error: `${field.replaceAll('_',' ')} must be a non-negative whole number.` });
        row[field] = value;
      }
      if (row.minutes_played > 150) return respond(res, 400, { error: 'Minutes played cannot exceed 150.' });
      await sb('/rest/v1/player_match_stats?on_conflict=fixture_id,player_id', { method: 'POST', body: [row], headers: { Prefer: 'resolution=merge-duplicates,return=minimal' } });
      const allStats = await sb(`/rest/v1/player_match_stats?fixture_id=eq.${encodeURIComponent(row.fixture_id)}&select=*,players(position)`);
      const scored = scoreFixture(allStats);
      await sb('/rest/v1/player_match_stats?on_conflict=fixture_id,player_id', { method: 'POST', body: scored.map(item => ({ fixture_id: item.fixture_id, player_id: item.player_id, points: item.points })), headers: { Prefer: 'resolution=merge-duplicates,return=minimal' } });
      const saved = await sb(`/rest/v1/player_match_stats?fixture_id=eq.${encodeURIComponent(row.fixture_id)}&player_id=eq.${encodeURIComponent(row.player_id)}&select=*&limit=1`);
      return respond(res, 200, { ok: true, record: saved?.[0] });
    }
    if (action === 'upsertNews') {
      const item = body.news || {}, id = cleanId(item.id || item.title);
      if (!id || !item.title || !item.body) return respond(res, 400, { error: 'A headline and story are required.' });
      const saved = await sb('/rest/v1/news?on_conflict=id', { method: 'POST', body: [{ id, title: item.title.trim(), body: item.body.trim(), published_at: new Date().toISOString(), author_id: user.id }], headers: { Prefer: 'resolution=merge-duplicates,return=representation' } });
      return respond(res, 200, { ok: true, record: saved?.[0] });
    }
    if (action === 'delete') {
      if (!tables[body.resource] || !body.id) return respond(res, 400, { error: 'Choose a valid record to remove.' });
      await sb(`/rest/v1/${tables[body.resource]}?id=eq.${encodeURIComponent(body.id)}`, { method: 'DELETE' });
      return respond(res, 200, { ok: true });
    }
    return respond(res, 400, { error: 'Unknown admin action.' });
  } catch (error) {
    return respond(res, error.status || 500, { error: error.message || 'The change could not be saved.' });
  }
}
