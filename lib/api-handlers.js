// lib/api-handlers.js

// Helper to easily return JSON
export function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

// Handler for /api/scores
export async function handleScores(request, env) {
  // TODO: Replace this with your actual database fetch logic
  const scores = { 
    homeTeam: "Bulldogs", 
    awayTeam: "Magpies", 
    homeScore: 85, 
    awayScore: 90 
  };
  return jsonResponse(scores);
}

// Handler for /api/fixtures
export async function handleFixtures(request, env) {
  const fixtures = [
    { date: "2026-12-12", team1: "Lions", team2: "Tigers" },
    { date: "2026-12-13", team1: "Eagles", team2: "Hawks" }
  ];
  return jsonResponse(fixtures);
}