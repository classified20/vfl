import { sb, respond } from '../lib/vercel-handler-compat.js';
import { generateTeamOfWeek, getCurrentGameweek, standingsFor } from '../lib/fantasy-leaderboard.js';

export default async function handler(req, res) {
  if (req.method !== 'GET') return respond(res, 405, { error: 'Method not allowed.' });
  try {
    const [profiles, squads, fixtures, stats, players, published] = await Promise.all([
      sb('/rest/v1/fantasy_manager_profiles?select=user_id,display_name&order=display_name.asc'),
      sb('/rest/v1/fantasy_squads?select=user_id,gameweek,player_ids,bench_ids,lineup,captain_id,vice_captain_id,formation,chip,transfer_penalty'),
      sb('/rest/v1/fixtures?select=id,gameweek,status'),
      sb('/rest/v1/player_match_stats?select=fixture_id,player_id,minutes_played,points'),
      sb('/rest/v1/players?select=id,name,position,team_id,price'),
      sb('/rest/v1/team_of_week?select=gameweek,formation,player_ids,total_points,published_at&order=gameweek.desc'),
    ]);
    const currentGameweek = getCurrentGameweek(fixtures || []);
    const url = new URL(req.url || '/', 'http://localhost');
    const requested = Number(url.searchParams.get('gameweek'));
    const gameweek = Number.isInteger(requested) && requested > 0 ? requested : currentGameweek;
    const managers = standingsFor(profiles || [], squads || [], stats || [], fixtures || [], players || [], gameweek);
    const selected = generateTeamOfWeek(gameweek, stats || [], fixtures || [], players || []);
    const savedWeek = (published || []).find(row => Number(row.gameweek) === gameweek);
    const publishedIds = new Set(savedWeek?.player_ids || []);
    const weekFixtureIds = new Set((fixtures || []).filter(fixture => (Number(fixture.gameweek) || 1) === gameweek).map(fixture => fixture.id));
    const publishedPoints = new Map();
    for (const stat of stats || []) if (weekFixtureIds.has(stat.fixture_id) && publishedIds.has(stat.player_id)) publishedPoints.set(stat.player_id, (publishedPoints.get(stat.player_id) || 0) + (Number(stat.points) || 0));
    const publishedTeam = savedWeek ? {
      ...savedWeek,
      total_points: [...publishedPoints.values()].reduce((sum, points) => sum + points, 0),
      players: (players || []).filter(player => publishedIds.has(player.id)).map(player => ({ ...player, points: publishedPoints.get(player.id) || 0 })),
    } : null;
    return respond(res, 200, { current_gameweek: currentGameweek, gameweek, managers, team_of_week: publishedTeam, team_of_week_preview: selected });
  } catch (error) {
    return respond(res, 503, { error: error.message || 'Unable to calculate the manager leaderboard.' });
  }
}

