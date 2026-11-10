export function getCurrentGameweek(fixtures) {
  const rows = fixtures.map(fixture => ({ ...fixture, gameweek: Number(fixture.gameweek) || 1 }));
  const live = rows.filter(fixture => fixture.status === 'live').map(fixture => fixture.gameweek);
  const finished = rows.filter(fixture => fixture.status === 'finished').map(fixture => fixture.gameweek);
  const upcoming = rows.filter(fixture => fixture.status === 'upcoming').map(fixture => fixture.gameweek);
  return live.length ? Math.max(...live) : finished.length ? Math.max(...finished) : upcoming.length ? Math.min(...upcoming) : 1;
}

export function standingsFor(members, squads, stats, fixtures, playerRows, gameweek = getCurrentGameweek(fixtures)) {
  const matches = fixtures.map(fixture => ({ ...fixture, gameweek: Number(fixture.gameweek) || 1 }));
  const positions = new Map(playerRows.map(player => [player.id, player.position]));
  const statsByWeek = new Map();
  for (const row of stats) {
    const week = Number(matches.find(fixture => fixture.id === row.fixture_id)?.gameweek) || 1;
    const key = `${week}:${row.player_id}`;
    const score = statsByWeek.get(key) || { points: 0, minutes: 0 };
    score.points += Number(row.points) || 0;
    score.minutes += Number(row.minutes_played) || 0;
    statsByWeek.set(key, score);
  }
  const fixturesByWeek = new Map();
  for (const fixture of matches) fixturesByWeek.set(fixture.gameweek, [...(fixturesByWeek.get(fixture.gameweek) || []), fixture]);
  const scoreWeek = (squad, week) => {
    const point = id => statsByWeek.get(`${week}:${id}`)?.points || 0;
    const minutes = id => statsByWeek.get(`${week}:${id}`)?.minutes || 0;
    let starters = Object.values(squad.lineup || {}).filter(id => typeof id === 'string');
    const weekFixtures = fixturesByWeek.get(week) || [];
    if (weekFixtures.length && weekFixtures.every(fixture => fixture.status === 'finished')) {
      const bench = [...(squad.bench_ids || [])];
      let fieldSubs = 0;
      for (const missing of starters.filter(id => minutes(id) === 0)) {
        const position = positions.get(missing);
        let replacementIndex = -1;
        if (position === 'GK') replacementIndex = bench.findIndex(id => positions.get(id) === 'GK' && minutes(id) > 0);
        else if (fieldSubs < 3) replacementIndex = bench.findIndex(id => {
          const subPosition = positions.get(id);
          if (!subPosition || subPosition === 'GK' || minutes(id) === 0) return false;
          const nextPositions = starters.filter(starter => starter !== missing).map(starter => positions.get(starter));
          nextPositions.push(subPosition);
          return nextPositions.filter(value => value === 'DEF').length >= 3 && nextPositions.filter(value => value === 'FWD').length >= 1;
        });
        if (replacementIndex >= 0) {
          const replacement = bench.splice(replacementIndex, 1)[0];
          starters = starters.filter(id => id !== missing);
          starters.push(replacement);
          if (position !== 'GK') fieldSubs++;
        }
      }
    }
    let total = starters.reduce((sum, id) => sum + point(id), 0);
    const captain = minutes(squad.captain_id) > 0 ? squad.captain_id : minutes(squad.vice_captain_id) > 0 ? squad.vice_captain_id : null;
    if (captain && starters.includes(captain)) total += point(captain) * (squad.chip === 'triple-captain' ? 2 : 1);
    if (squad.chip === 'bench-boost') for (const id of squad.bench_ids || []) total += point(id);
    return total - (Number(squad.transfer_penalty) || 0);
  };
  return members.map(member => {
    const managerSquads = squads.filter(squad => squad.user_id === member.user_id);
    const weekly = managerSquads.map(squad => ({ gameweek: Number(squad.gameweek), points: scoreWeek(squad, Number(squad.gameweek)) }));
    return {
      user_id: member.user_id,
      name: member.manager?.display_name || member.display_name || `Manager ${member.user_id.slice(0, 5)}`,
      gameweek_points: weekly.find(row => row.gameweek === gameweek)?.points || 0,
      total_points: weekly.reduce((sum, row) => sum + row.points, 0),
      submitted_gameweeks: weekly.length,
      is_current_user: !!member.is_current_user,
    };
  }).sort((a, b) => b.total_points - a.total_points || b.gameweek_points - a.gameweek_points || a.name.localeCompare(b.name))
    .map((member, index) => ({ ...member, rank: index + 1, current_gameweek: gameweek }));
}

export function generateTeamOfWeek(gameweek, stats, fixtures, players) {
  const fixtureWeeks = new Map(fixtures.map(fixture => [fixture.id, Number(fixture.gameweek) || 1]));
  const byPlayer = new Map();
  for (const row of stats) {
    if (fixtureWeeks.get(row.fixture_id) !== Number(gameweek)) continue;
    const player = players.find(item => item.id === row.player_id);
    if (!player) continue;
    const entry = byPlayer.get(player.id) || { id: player.id, name: player.name, position: player.position, team_id: player.team_id, points: 0, minutes: 0 };
    entry.points += Number(row.points) || 0;
    entry.minutes += Number(row.minutes_played) || 0;
    byPlayer.set(player.id, entry);
  }
  const candidates = [...byPlayer.values()].filter(player => player.minutes > 0 && ['GK', 'DEF', 'MID', 'FWD'].includes(player.position));
  const formations = [{ GK: 1, DEF: 3, MID: 4, FWD: 3 }, { GK: 1, DEF: 4, MID: 3, FWD: 3 }, { GK: 1, DEF: 4, MID: 4, FWD: 2 }, { GK: 1, DEF: 3, MID: 5, FWD: 2 }, { GK: 1, DEF: 4, MID: 5, FWD: 1 }];
  const positions = ['GK', 'DEF', 'MID', 'FWD'];
  let best = null;
  for (const target of formations) {
    const clubs = new Map();
    for (const player of candidates) clubs.set(player.team_id, [...(clubs.get(player.team_id) || []), player]);
    let states = new Map([['0,0,0,0', { counts: { GK: 0, DEF: 0, MID: 0, FWD: 0 }, players: [], points: 0 }]]);
    for (const clubPlayers of clubs.values()) {
      const byPosition = Object.fromEntries(positions.map(position => [position, clubPlayers.filter(player => player.position === position).sort((a, b) => b.points - a.points || a.name.localeCompare(b.name))]));
      const options = [];
      for (let gk = 0; gk <= Math.min(1, byPosition.GK.length); gk++)
        for (let def = 0; def <= Math.min(3, target.DEF, byPosition.DEF.length); def++)
          for (let mid = 0; mid <= Math.min(3, target.MID, byPosition.MID.length); mid++)
            for (let fwd = 0; fwd <= Math.min(3, target.FWD, byPosition.FWD.length); fwd++) {
              if (gk + def + mid + fwd > 3) continue;
              const counts = { GK: gk, DEF: def, MID: mid, FWD: fwd };
              const selected = positions.flatMap(position => byPosition[position].slice(0, counts[position]));
              options.push({ counts, players: selected, points: selected.reduce((sum, player) => sum + player.points, 0) });
            }
      const next = new Map();
      for (const state of states.values()) for (const option of options) {
        const counts = Object.fromEntries(positions.map(position => [position, state.counts[position] + option.counts[position]]));
        if (positions.some(position => counts[position] > target[position])) continue;
        const key = positions.map(position => counts[position]).join(','), points = state.points + option.points, previous = next.get(key);
        if (!previous || points > previous.points) next.set(key, { counts, points, players: [...state.players, ...option.players] });
      }
      states = next;
    }
    const completed = states.get(positions.map(position => target[position]).join(','));
    if (completed && (!best || completed.points > best.total_points)) best = {
      formation: `${target.DEF}-${target.MID}-${target.FWD}`,
      total_points: completed.points,
      players: completed.players.sort((a, b) => positions.indexOf(a.position) - positions.indexOf(b.position) || b.points - a.points),
    };
  }
  return best ? { gameweek: Number(gameweek), ...best } : { gameweek: Number(gameweek), formation: null, total_points: 0, players: [] };
}

