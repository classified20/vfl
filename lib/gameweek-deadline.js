export function getGameweekDeadlines(fixtures = []) {
  const earliest = new Map();
  for (const fixture of fixtures) {
    if (fixture?.status === 'postponed') continue;
    const gameweek = Number(fixture?.gameweek);
    const kickoff = Date.parse(fixture?.kickoff_at);
    if (!Number.isInteger(gameweek) || gameweek < 1 || !Number.isFinite(kickoff)) continue;
    const current = earliest.get(gameweek);
    if (current === undefined || kickoff < current) earliest.set(gameweek, kickoff);
  }
  return Object.fromEntries([...earliest].map(([gameweek, kickoff]) => [gameweek, new Date(kickoff).toISOString()]));
}
export function getGameweekDeadline(fixtures = [], gameweek) {
  const requested = Number(gameweek);
  if (!Number.isInteger(requested) || requested < 1) return null;
  return getGameweekDeadlines(fixtures)[requested] || null;
}
