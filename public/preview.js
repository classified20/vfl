const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
const initials = name => String(name || '').split(/\s+/).slice(0, 2).map(part => part[0] || '').join('').toUpperCase();

function teamBadge(team) {
  if (team.logo_url) return `<img class="public-team-badge" src="${escapeHtml(team.logo_url)}" alt="${escapeHtml(team.name)} badge" loading="lazy" />`;
  const color = /^#[0-9a-f]{6}$/i.test(team.primary_color || '') ? team.primary_color : '#581b34';
  return `<span class="public-team-badge public-team-badge-fallback" style="--badge-color:${color}">${escapeHtml(team.short_name || initials(team.name))}</span>`;
}

function playerPhoto(player) {
  if (player.photo_url) return `<img class="public-player-photo" src="${escapeHtml(player.photo_url)}" alt="${escapeHtml(player.name)}" loading="lazy" />`;
  return `<span class="public-player-photo public-player-fallback">${escapeHtml(initials(player.name))}</span>`;
}

function coachCard(team) {
  if (!team.coach_name) return '';
  const image = team.coach_photo_url
    ? `<img src="${escapeHtml(team.coach_photo_url)}" alt="${escapeHtml(team.coach_name)}" loading="lazy"/>`
    : `<span class="public-coach-fallback">${escapeHtml(initials(team.coach_name))}</span>`;
  return `<div class="public-preview-coach">${image}<span><small>TEAM COACH</small><b>${escapeHtml(team.coach_name)}</b></span></div>`;
}

function renderTeams(teams, players) {
  const grid = document.querySelector('#team-grid');
  if (!teams.length) {
    grid.innerHTML = '<div class="public-preview-empty">Teams and player profiles will appear here when the league administrator adds them.</div>';
    return;
  }
  grid.innerHTML = teams.map(team => {
    const positionOrder = { GK: 0, DEF: 1, MID: 2, FWD: 3 };
    const roster = players.filter(player => player.team_id === team.id).sort((a, b) => positionOrder[a.position] - positionOrder[b.position] || a.name.localeCompare(b.name));
    return `<article class="preview-team-card"><header class="preview-team-header">${teamBadge(team)}<div><h2>${escapeHtml(team.name)}</h2><small>${roster.length} ${roster.length === 1 ? 'player' : 'players'} available</small></div></header>${coachCard(team)}${team.jersey_url ? `<figure class="public-preview-kit"><img src="${escapeHtml(team.jersey_url)}" alt="${escapeHtml(team.name)} team jersey" loading="lazy"/><figcaption>Team jersey</figcaption></figure>` : ''}<div class="preview-player-list">${roster.map(player => `<div class="preview-player">${playerPhoto(player)}<span class="preview-player-name"><b>${player.shirt_number == null ? '' : `#${Number(player.shirt_number)} `}${escapeHtml(player.name)}</b><small>${escapeHtml(player.position)}${player.bio ? ` · ${escapeHtml(player.bio)}` : ''}</small></span><strong>UGX ${Number(player.price || 0).toFixed(1)}m</strong></div>`).join('') || '<p class="preview-no-players">Player details will be added soon.</p>'}</div></article>`;
  }).join('');
}

document.querySelector('#share-url').value = location.href;
document.querySelector('#share-copy').addEventListener('click', async () => {
  const input = document.querySelector('#share-url');
  try {
    await navigator.clipboard.writeText(input.value);
    document.querySelector('#roster-status').textContent = 'Preview link copied. Send it to your friends.';
  } catch {
    input.focus();
    input.select();
    document.querySelector('#roster-status').textContent = 'Preview link selected. Copy it to share.';
  }
});

async function loadPublicRoster() {
  const status = document.querySelector('#roster-status');
  try {
    const response = await fetch('/api/roster', { headers: { Accept: 'application/json' }, cache: 'no-store' });
    const data = await response.json();
    if (!response.ok || data.error) throw new Error('The roster is temporarily unavailable. Please try again shortly.');
    if (!data.configured) {
      status.textContent = 'The public roster has not been connected yet. Team and player details will appear here after setup.';
      renderTeams([], []);
      return;
    }
    const teams = data.teams || [];
    const players = data.players || [];
    renderTeams(teams, players);
    status.textContent = teams.length ? `${teams.length} ${teams.length === 1 ? 'team' : 'teams'} · ${players.length} available ${players.length === 1 ? 'player' : 'players'} · refreshes automatically` : 'Roster is ready for the league administrator to add teams and players.';
  } catch (error) {
    status.textContent = error.message || 'The roster is temporarily unavailable. Please try again shortly.';
  }
}

loadPublicRoster();
setInterval(loadPublicRoster, 60_000);
