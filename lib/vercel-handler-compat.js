import { AsyncLocalStorage } from 'node:async_hooks';

const requestEnv = new AsyncLocalStorage();
export const withWorkerEnv = (env, callback) => requestEnv.run(env, callback);
const activeEnv = env => env || requestEnv.getStore() || {};

export function getConfig(env) {
  const { SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY } = activeEnv(env);
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY || !SUPABASE_SERVICE_ROLE_KEY) return null;
  return { url: SUPABASE_URL.replace(/\/$/, ''), anon: SUPABASE_ANON_KEY, service: SUPABASE_SERVICE_ROLE_KEY };
}

export async function sb(path, { method = 'GET', body, headers = {} } = {}, env) {
  const config = getConfig(env);
  if (!config) throw new Error('Supabase is not configured.');
  const response = await fetch(config.url + path, {
    method,
    headers: {
      apikey: config.service,
      Authorization: 'Bearer ' + config.service,
      ...(body instanceof Uint8Array ? {} : { 'Content-Type': 'application/json' }),
      ...headers,
    },
    body: body instanceof Uint8Array ? body : body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  if (!response.ok) {
    let detail = text;
    try { detail = JSON.parse(text).message || JSON.parse(text).error_description || text; } catch {}
    throw Object.assign(new Error(detail || 'Supabase request failed.'), { status: response.status });
  }
  return text ? JSON.parse(text) : null;
}

function header(req, name) {
  const headers = req?.headers;
  return headers?.get ? headers.get(name) : headers?.[name.toLowerCase()] || headers?.[name];
}
function cookieValue(req, name) {
  const raw = header(req, 'cookie') || '';
  for (const part of raw.split(';')) {
    const index = part.indexOf('=');
    if (index < 0) continue;
    if (part.slice(0, index).trim() === name) return decodeURIComponent(part.slice(index + 1).trim());
  }
  return '';
}
const COOKIE = '__Host-vfl_session';

export function setSessionCookie(res, session) {
  const value = Buffer.from(JSON.stringify(session)).toString('base64url');
  const maxAge = session.refresh_token
    ? 60 * 60 * 24 * 30
    : Math.max(0, Math.min(60 * 60 * 24 * 30, Number(session.expires_at ? session.expires_at - Date.now() / 1000 : 3600)));
  res.setHeader('Set-Cookie', COOKIE + '=' + value + '; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=' + Math.floor(maxAge));
}
export function clearSessionCookie(res) {
  res.setHeader('Set-Cookie', COOKIE + '=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0');
}

export function requireSameOrigin(req) {
  const origin = header(req, 'origin');
  const host = header(req, 'x-forwarded-host') || header(req, 'host');
  if (!origin || !host || new URL(origin).host !== host) {
    throw Object.assign(new Error('Request origin was not accepted.'), { status: 403 });
  }
}
async function loadSession(req, res) {
  const config = getConfig();
  if (!config) throw Object.assign(new Error('Account service is not configured.'), { status: 503 });
  let session;
  try {
    const stored = cookieValue(req, COOKIE);
    session = stored ? JSON.parse(Buffer.from(stored, 'base64url').toString('utf8')) : null;
  } catch { session = null; }
  if (!session?.access_token) throw Object.assign(new Error('Please sign in to continue.'), { status: 401 });

  if (Number(session.expires_at) && session.expires_at < Date.now() / 1000 + 60 && session.refresh_token) {
    const refreshed = await fetch(config.url + '/auth/v1/token?grant_type=refresh_token', {
      method: 'POST',
      headers: { apikey: config.anon, 'Content-Type': 'application/json' },
      body: JSON.stringify({ refresh_token: session.refresh_token }),
    });
    if (!refreshed.ok) {
      clearSessionCookie(res);
      throw Object.assign(new Error('Your session has expired. Please sign in again.'), { status: 401 });
    }
    const result = await refreshed.json();
    session = {
      access_token: result.access_token,
      refresh_token: result.refresh_token,
      expires_at: result.expires_at || Date.now() / 1000 + (result.expires_in || 3600),
    };
    setSessionCookie(res, session);
  }

  const response = await fetch(config.url + '/auth/v1/user', {
    headers: { apikey: config.anon, Authorization: 'Bearer ' + session.access_token },
  });
  if (!response.ok) {
    clearSessionCookie(res);
    throw Object.assign(new Error('Your session has expired. Please sign in again.'), { status: 401 });
  }
  return { user: await response.json(), session };
}
export async function requireAdmin(req, res) {
  const { user } = await loadSession(req, res);
  const admins = await sb('/rest/v1/admin_users?user_id=eq.' + encodeURIComponent(user.id) + '&select=user_id&limit=1');
  if (!admins?.length) throw Object.assign(new Error('This account is not authorized to manage the league.'), { status: 403 });
  return user;
}
export async function requireUser(req, res) {
  return (await loadSession(req, res)).user;
}
export async function exchangeLegacyToken(req, res, token) {
  const config = getConfig();
  if (!config || !token || token.length > 4096) throw Object.assign(new Error('Please sign in again.'), { status: 401 });
  const response = await fetch(config.url + '/auth/v1/user', {
    headers: { apikey: config.anon, Authorization: 'Bearer ' + token },
  });
  if (!response.ok) throw Object.assign(new Error('Please sign in again.'), { status: 401 });
  const user = await response.json();
  let expires_at = Date.now() / 1000 + 3600;
  try { expires_at = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8')).exp || expires_at; } catch {}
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
