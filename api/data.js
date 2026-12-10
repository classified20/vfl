import { getConfig, sb, respond } from '../lib/vercel-handler-compat.js';
import { getGameweekDeadlines } from '../lib/gameweek-deadline.js';

export default async function handler(req, res) {
  if (req.method !== 'GET') return respond(res, 405, { error: 'Method not allowed.' });
  if (!getConfig()) return respond(res, 200, { configured: false });
  try {
    const [teams, players, fixtures, news, playerStats] = await Promise.all([
      sb('/rest/v1/teams?select=*&order=name.asc'),
      sb('/rest/v1/players?select=*&order=name.asc'),
      sb('/rest/v1/fixtures?select=*&order=kickoff_at.asc'),
      sb('/rest/v1/news?select=*&order=published_at.desc'),
      sb('/rest/v1/player_match_stats?select=*&order=updated_at.desc'),
    ]);
    const config = getConfig();
    const mediaUrl = path => path ? `${config.url}/storage/v1/object/public/league-media/${path.split('/').map(encodeURIComponent).join('/')}` : null;
    const withMediaTeams = teams.map(team => ({ ...team, logo_url: team.logo_path ? `${config.url}/storage/v1/object/public/team-logos/${team.logo_path.split('/').map(encodeURIComponent).join('/')}` : null, jersey_url: mediaUrl(team.jersey_path), coach_photo_url: mediaUrl(team.coach_photo_path) }));
    const withMediaPlayers = players.map(player => ({ ...player, photo_url: mediaUrl(player.photo_path) }));
    return respond(res, 200, { configured: true, teams: withMediaTeams, players: withMediaPlayers, fixtures, news, player_stats: playerStats, gameweek_deadlines: getGameweekDeadlines(fixtures) });
  } catch (error) {
    return respond(res, 503, { configured: true, error: error.message });
  }
}
