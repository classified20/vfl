import { getConfig, sb, respond } from '../lib/supabase.js';

export default async function handler(req, res) {
  if (req.method !== 'GET') return respond(res, 405, { error: 'Method not allowed.' });
  if (!getConfig()) return respond(res, 200, { configured: false });
  try {
    const [teams, players, fixtures, news] = await Promise.all([
      sb('/rest/v1/teams?select=*&order=name.asc'),
      sb('/rest/v1/players?select=*&order=name.asc'),
      sb('/rest/v1/fixtures?select=*&order=kickoff_at.asc'),
      sb('/rest/v1/news?select=*&order=published_at.desc'),
    ]);
    const config = getConfig();
    const withLogos = teams.map(team => ({ ...team, logo_url: team.logo_path ? `${config.url}/storage/v1/object/public/team-logos/${team.logo_path.split('/').map(encodeURIComponent).join('/')}` : null }));
    return respond(res, 200, { configured: true, teams: withLogos, players, fixtures, news });
  } catch (error) {
    return respond(res, 503, { configured: true, error: error.message });
  }
}

