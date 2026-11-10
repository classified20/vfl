import { getConfig, requireAdmin, sb, respond, readJson } from '../../lib/supabase.js';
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
  if (!getConfig()) return respond(res, 503, { error: 'Admin service is not configured.' });
  try {
    const user = await requireAdmin(req);
    const body = await readJson(req);
    const { action } = body;
    if (action === 'upsertTeam') {
      const team = body.team || {};
      const id = cleanId(team.id || team.name);
      if (!id || !team.name || !team.short_name) return respond(res, 400, { error: 'Team name and short name are required.' });
      let logo_path = team.logo_path || null;
      if (!body.image?.data && !logo_path) {
        const existing = await sb(`/rest/v1/teams?id=eq.${encodeURIComponent(id)}&select=logo_path&limit=1`);
        logo_path = existing?.[0]?.logo_path || null;
      }
      if (body.image?.data) {
        const mime = body.image.type;
        if (!['image/png', 'image/jpeg', 'image/webp'].includes(mime)) return respond(res, 400, { error: 'Use a PNG, JPG or WebP image.' });
        const bytes = Uint8Array.from(Buffer.from(body.image.data, 'base64'));
        if (bytes.byteLength > 5 * 1024 * 1024) return respond(res, 413, { error: 'Badge image must be 5 MB or smaller.' });
        const ext = mime === 'image/jpeg' ? 'jpg' : mime.split('/')[1];
        logo_path = `teams/${id}.${ext}`;
        await sb(`/storage/v1/object/team-logos/${logo_path}`, { method: 'POST', body: bytes, headers: { 'Content-Type': mime, 'x-upsert': 'true' } });
      }
      const saved = await sb('/rest/v1/teams?on_conflict=id', { method: 'POST', body: [{ id, name: team.name.trim(), short_name: team.short_name.trim().toUpperCase(), primary_color: team.primary_color || '#581b34', secondary_color: team.secondary_color || '#efd493', logo_path }], headers: { Prefer: 'resolution=merge-duplicates,return=representation' } });
      return respond(res, 200, { ok: true, record: saved?.[0] });
    }
    if (action === 'upsertPlayer') {
      const player = body.player || {}, id = cleanId(player.id || player.name);
      if (!id || !player.name || !player.team_id || !player.position) return respond(res, 400, { error: 'Player name, team and position are required.' });
      const existing = await sb(`/rest/v1/players?id=eq.${encodeURIComponent(id)}&select=photo_path&limit=1`);
      const photo_path = await saveMedia(body.image, 'players', id) || existing?.[0]?.photo_path || null;
      const saved = await sb('/rest/v1/players?on_conflict=id', { method: 'POST', body: [{ id, name: player.name.trim(), team_id: player.team_id, position: player.position, price: Number(player.price) || 0, bio: String(player.bio || '').trim(), photo_path }], headers: { Prefer: 'resolution=merge-duplicates,return=representation' } });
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

