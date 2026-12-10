// lib/supabase.js (Cloudflare Worker Version)

const COOKIE_NAME = '__Host-vfl_session';

export function getConfig(env) {
  if (!env.SUPABASE_URL || !env.SUPABASE_ANON_KEY || !env.SUPABASE_SERVICE_ROLE_KEY) {
    throw new Error('Supabase is not configured.');
  }
  return {
    url: env.SUPABASE_URL.replace(/\/$/, ''),
    anon: env.SUPABASE_ANON_KEY,
    service: env.SUPABASE_SERVICE_ROLE_KEY
  };
}

export async function sb(path, { method = 'GET', body, headers = {} } = {}, env) {
  const config = getConfig(env);
  const response = await fetch(`${config.url}${path}`, {
    method,
    headers: {
      apikey: config.service,
      Authorization: `Bearer ${config.service}`,
      ...(body instanceof Uint8Array ? {} : { 'Content-Type': 'application/json' }),
      ...headers,
    },
    body: body instanceof Uint8Array ? body : body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  if (!response.ok) throw new Error(text || `Supabase request failed (${response.status}).`);
  return text ? JSON.parse(text) : null;
}

// --- Cookie & Session Helpers ---

function parseCookies(request) {
  const cookieHeader = request.headers.get('cookie') || '';
  const cookies = {};
  cookieHeader.split(';').forEach(part => {
    const [key, ...valueParts] = part.trim().split('=');
    if (key) cookies[key.trim()] = decodeURIComponent(valueParts.join('='));
  });
  return cookies;
}

function readStoredSession(request) {
  try {
    const cookies = parseCookies(request);
    const cookieValue = cookies[COOKIE_NAME];
    if (!cookieValue) return null;
    // Web standard base64 decoding
    const decoded = atob(cookieValue.replace(/-/g, '+').replace(/_/g, '/'));
    return JSON.parse(decoded);
  } catch {
    return null;
  }
}

// Helper to return a response with the session cookie set
export function createSessionResponse(session, body = null, status = 200) {
  const maxAge = session.refresh_token
    ? 60 * 60 * 24 * 30
    : Math.max(0, Math.min(60 * 60 * 24 * 30, Number(session.expires_at ? session.expires_at - Date.now() / 1000 : 60 * 60)));

  const value = btoa(JSON.stringify(session)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const cookieHeader = `${COOKIE_NAME}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${Math.floor(maxAge)}`;

  const headers = new Headers({
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Set-Cookie': cookieHeader
  });

  return new Response(body !== null ? JSON.stringify(body) : null, { status, headers });
}

// Helper to clear the session cookie
export function createClearSessionResponse(body = null, status = 200) {
  const headers = new Headers({
    'Content-Type': 'application/json; charset=utf-8',
    'Set-Cookie': `${COOKIE_NAME}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`
  });
  return new Response(body !== null ? JSON.stringify(body) : null, { status, headers });
}

export function requireSameOrigin(request) {
  const origin = request.headers.get('origin');
  const host = request.headers.get('x-forwarded-host') || request.headers.get('host');
  if (!origin || !host || new URL(origin).host !== host) {
    throw Object.assign(new Error('Request origin was not accepted.'), { status: 403 });
  }
}

async function loadSession(request, env) {
  const config = getConfig(env);
  let session = readStoredSession(request);

  if (!config || !session?.access_token) {
    throw Object.assign(new Error('Please sign in to continue.'), { status: 401 });
  }

  // Refresh token logic
  if (Number(session.expires_at) && session.expires_at < Date.now() / 1000 + 60 && session.refresh_token) {
    const refreshed = await fetch(`${config.url}/auth/v1/token?grant_type=refresh_token`, {
      method: 'POST',
      headers: { apikey: config.anon, 'Content-Type': 'application/json' },
      body: JSON.stringify({ refresh_token: session.refresh_token })
    });

    if (!refreshed.ok) {
      throw Object.assign(new Error('Your session has expired. Please sign in again.'), { status: 401, clearCookie: true });
    }

    const result = await refreshed.json();
    session = {
      access_token: result.access_token,
      refresh_token: result.refresh_token,
      expires_at: result.expires_at || Date.now() / 1000 + (result.expires_in || 3600)
    };
  }

  const response = await fetch(`${config.url}/auth/v1/user`, {
    headers: { apikey: config.anon, Authorization: `Bearer ${session.access_token}` }
  });

  if (!response.ok) {
    throw Object.assign(new Error('Your session has expired. Please sign in again.'), { status: 401, clearCookie: true });
  }

  return { user: await response.json(), session };
}

export async function requireAdmin(request, env) {
  const { user } = await loadSession(request, env);
  const admins = await sb(`/rest/v1/admin_users?user_id=eq.${encodeURIComponent(user.id)}&select=user_id&limit=1`, {}, env);
  if (!admins?.length) {
    throw Object.assign(new Error('This account is not authorized to manage the league.'), { status: 403 });
  }
  return user;
}

export async function requireUser(request, env) {
  return (await loadSession(request, env)).user;
}

export async function exchangeLegacyToken(request, token, env) {
  const config = getConfig(env);
  if (!config || !token || token.length > 4096) {
    throw Object.assign(new Error('Please sign in again.'), { status: 401 });
  }

  const response = await fetch(`${config.url}/auth/v1/user`, {
    headers: { apikey: config.anon, Authorization: `Bearer ${token}` }
  });

  if (!response.ok) {
    throw Object.assign(new Error('Please sign in again.'), { status: 401 });
  }

  const user = await response.json();
  let expires_at = Date.now() / 1000 + 3600;
  try {
    expires_at = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).exp || expires_at;
  } catch { /* Supabase validates the token independently. */ }

  return { user, session: { access_token: token, expires_at } };
}

export async function readJson(request, maxBytes = 1024 * 1024) {
  const text = await request.text();
  if (text.length > maxBytes) throw Object.assign(new Error('Request is too large.'), { status: 413 });
  return text ? JSON.parse(text) : {};
}