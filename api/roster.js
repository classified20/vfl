import { getConfig, sb, respond } from '../lib/vercel-handler-compat.js';

export default async function handler(req, res) {
  if (req.method !== 'GET') return respond(res, 405, { error: 'Method not allowed.' });
  const config = getConfig();
  if (!config) return respond(res, 200, { configured: false, teams: [], players: [] });
  try {
    const [teams, players] = await Promise.all([
      sb('/rest/v1/teams?select=id,name,short_name,primary_color,secondary_color,logo_path,jersey_path,coach_name,coach_photo_path&order=name.asc'),
      sb('/rest/v1/players?select=id,name,position,price,bio,photo_path,team_id,shirt_number&order=name.asc'),
    ]);
    const mediaUrl = path => path ? `${config.url}/storage/v1/object/public/league-media/${path.split('/').map(encodeURIComponent).join('/')}` : null;
    const responseTeams = teams.map(team => ({
      id: team.id,
      name: team.name,
      short_name: team.short_name,
      primary_color: team.primary_color,
      secondary_color: team.secondary_color,
      logo_url: team.logo_path ? `${config.url}/storage/v1/object/public/team-logos/${team.logo_path.split('/').map(encodeURIComponent).join('/')}` : null,
      jersey_url: mediaUrl(team.jersey_path),
      coach_name: team.coach_name,
      coach_photo_url: mediaUrl(team.coach_photo_path),
    }));
    const responsePlayers = players.map(player => ({
      id: player.id,
      name: player.name,
      position: player.position,
      price: player.price,
      shirt_number: player.shirt_number,
      bio: player.bio,
      team_id: player.team_id,
      photo_url: mediaUrl(player.photo_path),
    }));
    return respond(res, 200, { configured: true, teams: responseTeams, players: responsePlayers });
  } catch {
    return respond(res, 503, { error: 'The public roster is temporarily unavailable.' });
  }
}
