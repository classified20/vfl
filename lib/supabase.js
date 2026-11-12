export function getConfig() {
  const { SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY } = process.env;
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY || !SUPABASE_SERVICE_ROLE_KEY) return null;
  return { url: SUPABASE_URL.replace(/\/$/, ''), anon: SUPABASE_ANON_KEY, service: SUPABASE_SERVICE_ROLE_KEY };
}

export async function sb(path, { method = 'GET', body, headers = {} } = {}) {
  const config = getConfig();
  if (!config) throw new Error('Supabase is not configured.');
  const response = await fetch(`${config.url}${path}`, {
    method,
    headers: { apikey: config.service, Authorization: `Bearer ${config.service}`, ...(body instanceof Uint8Array ? {} : { 'Content-Type': 'application/json' }), ...headers },
    body: body instanceof Uint8Array ? body : body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  if (!response.ok) throw new Error(text || `Supabase request failed (${response.status}).`);
  return text ? JSON.parse(text) : null;
}

const COOKIE = '__Host-vfl_session';
function parseCookies(req) {
  return Object.fromEntries(String(req.headers.cookie || '').split(';').map(part => part.trim().split(/=(.*)/s).slice(0, 2)).filter(([key, value]) => key && value !== undefined).map(([key, value]) => [key, decodeURIComponent(value)]));
}
function readStoredSession(req) {
  try { return JSON.parse(Buffer.from(parseCookies(req)[COOKIE] || '', 'base64url').toString('utf8')); } catch { return null; }
}
export function setSessionCookie(res, session) {
  const maxAge = session.refresh_token ? 60 * 60 * 24 * 30 : Math.max(0, Math.min(60 * 60 * 24 * 30, Number(session.expires_at ? session.expires_at - Date.now() / 1000 : 60 * 60)));
  const value = Buffer.from(JSON.stringify(session)).toString('base64url');
  res.setHeader('Set-Cookie', `${COOKIE}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${Math.floor(maxAge)}`);
}
export function clearSessionCookie(res) {
  res.setHeader('Set-Cookie', `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`);
}
export function requireSameOrigin(req) {
  const origin = req.headers.origin;
  const host = req.headers['x-forwarded-host'] || req.headers.host;
  if (!origin || !host || new URL(origin).host !== host) throw Object.assign(new Error('Request origin was not accepted.'), { status: 403 });
}
async function loadSession(req, res) {
  const config = getConfig();
  let session = readStoredSession(req);
  if (!config || !session?.access_token) throw Object.assign(new Error('Please sign in to continue.'), { status: 401 });
  if (Number(session.expires_at) && session.expires_at < Date.now() / 1000 + 60 && session.refresh_token) {
    const refreshed = await fetch(`${config.url}/auth/v1/token?grant_type=refresh_token`, { method: 'POST', headers: { apikey: config.anon, 'Content-Type': 'application/json' }, body: JSON.stringify({ refresh_token: session.refresh_token }) });
    if (!refreshed.ok) { clearSessionCookie(res); throw Object.assign(new Error('Your session has expired. Please sign in again.'), { status: 401 }); }
    const result = await refreshed.json();
    session = { access_token: result.access_token, refresh_token: result.refresh_token, expires_at: result.expires_at || Date.now() / 1000 + (result.expires_in || 3600) };
    setSessionCookie(res, session);
  }
  const response = await fetch(`${config.url}/auth/v1/user`, { headers: { apikey: config.anon, Authorization: `Bearer ${session.access_token}` } });
  if (!response.ok) { clearSessionCookie(res); throw Object.assign(new Error('Your session has expired. Please sign in again.'), { status: 401 }); }
  return { user: await response.json(), session };
}
export async function requireAdmin(req, res) {
  const { user } = await loadSession(req, res);
  const admins = await sb(`/rest/v1/admin_users?user_id=eq.${encodeURIComponent(user.id)}&select=user_id&limit=1`);
  if (!admins?.length) throw Object.assign(new Error('This account is not authorized to manage the league.'), { status: 403 });
  return user;
}
export async function requireUser(req, res) {
  return (await loadSession(req, res)).user;
}
export async function exchangeLegacyToken(req, res, token) {
  const config = getConfig();
  if (!config || !token || token.length > 4096) throw Object.assign(new Error('Please sign in again.'), { status: 401 });
  const response = await fetch(`${config.url}/auth/v1/user`, { headers: { apikey: config.anon, Authorization: `Bearer ${token}` } });
  if (!response.ok) throw Object.assign(new Error('Please sign in again.'), { status: 401 });
  const user = await response.json();
  let expires_at = Date.now() / 1000 + 3600;
  try { expires_at = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8')).exp || expires_at; } catch { /* Supabase validates the token independently. */ }
  setSessionCookie(res, { access_token: token, expires_at });
  return user;
}
export function respond(res, status, data) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.end(JSON.stringify(data));
}
export async function readJson(req, maxBytes = 1024 * 1024) {
  if (req.body && typeof req.body === 'object') {
    const size = Buffer.byteLength(JSON.stringify(req.body));
    if (size > maxBytes) throw Object.assign(new Error('Request is too large.'), { status: 413 });
    return req.body;
  }
  let raw = '';
  for await (const chunk of req) {
    raw += chunk;
    if (Buffer.byteLength(raw) > maxBytes) throw Object.assign(new Error('Request is too large.'), { status: 413 });
  }
  return raw ? JSON.parse(raw) : {};
}
