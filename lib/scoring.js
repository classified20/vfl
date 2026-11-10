export function calculateBasePoints(stats, position) {
  const minutes = Number(stats.minutes_played) || 0;
  if (!minutes) return 0;
  let points = minutes >= 60 ? 2 : 1;
  const goalValues = { GK: 6, DEF: 6, MID: 5, FWD: 4 };
  points += (Number(stats.goals) || 0) * goalValues[position];
  points += (Number(stats.assists) || 0) * 3;
  if (stats.clean_sheet && minutes >= 60) {
    if (position === 'GK' || position === 'DEF') points += 4;
    if (position === 'MID') points += 1;
  }
  if (position === 'GK') {
    points += Math.floor((Number(stats.saves) || 0) / 3);
    points += (Number(stats.penalty_saves) || 0) * 5;
  }
  if (position === 'GK' || position === 'DEF') points -= Math.floor((Number(stats.goals_conceded) || 0) / 2);
  const cbiThreshold = position === 'DEF' ? 10 : position === 'MID' || position === 'FWD' ? 12 : Infinity;
  if ((Number(stats.defensive_contributions) || 0) >= cbiThreshold) points += 2;
  points -= (Number(stats.yellow_cards) || 0);
  points -= (Number(stats.red_cards) || 0) * 3;
  points -= (Number(stats.penalties_missed) || 0) * 2;
  points -= (Number(stats.own_goals) || 0) * 2;
  return points;
}

export function scoreFixture(stats) {
  const rows = stats.map(row => ({ ...row, points: calculateBasePoints(row, row.players?.position || row.position) }));
  const ranked = rows.filter(row => Number(row.minutes_played) > 0 && Number(row.bps) > 0).sort((a, b) => Number(b.bps) - Number(a.bps));
  let previousBps = null;
  let rank = 0;
  ranked.forEach((row, index) => {
    const bps = Number(row.bps) || 0;
    if (bps !== previousBps) rank = index + 1;
    if (rank <= 3) row.points += [0, 3, 2, 1][rank];
    previousBps = bps;
  });
  return rows;
}

