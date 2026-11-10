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

export async function requireAdmin(req) {
  const config = getConfig();
  const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  if (!config || !token) throw Object.assign(new Error('Please sign in as an administrator.'), { status: 401 });
  const authResponse = await fetch(`${config.url}/auth/v1/user`, { headers: { apikey: config.anon, Authorization: `Bearer ${token}` } });
  if (!authResponse.ok) throw Object.assign(new Error('Your session has expired. Please sign in again.'), { status: 401 });
  const user = await authResponse.json();
  const admins = await sb(`/rest/v1/admin_users?user_id=eq.${encodeURIComponent(user.id)}&select=user_id&limit=1`);
  if (!admins?.length) throw Object.assign(new Error('This account is not authorized to manage the league.'), { status: 403 });
  return user;
}

export async function requireUser(req) {
  const config = getConfig();
  const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  if (!config || !token) throw Object.assign(new Error('Sign in to use friend leagues.'), { status: 401 });
  const response = await fetch(`${config.url}/auth/v1/user`, { headers: { apikey: config.anon, Authorization: `Bearer ${token}` } });
  if (!response.ok) throw Object.assign(new Error('Your session has expired. Please sign in again.'), { status: 401 });
  return response.json();
}

export function respond(res, status, data) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(data));
}

export async function readJson(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  let raw = '';
  for await (const chunk of req) raw += chunk;
  return raw ? JSON.parse(raw) : {};
}

