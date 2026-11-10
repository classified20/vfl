import { getConfig, sb, respond, readJson } from '../../lib/supabase.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return respond(res, 405, { error: 'Method not allowed.' });
  const config = getConfig();
  if (!config) return respond(res, 503, { error: 'Admin login is not configured yet. Complete the Supabase setup in README.md.' });
  try {
    const { email, password } = await readJson(req);
    if (!email || !password) return respond(res, 400, { error: 'Enter your admin email and password.' });
    const response = await fetch(`${config.url}/auth/v1/token?grant_type=password`, {
      method: 'POST', headers: { apikey: config.anon, 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }),
    });
    const session = await response.json();
    if (!response.ok) return respond(res, 401, { error: 'Email or password was not accepted.' });
    const admins = await sb(`/rest/v1/admin_users?user_id=eq.${encodeURIComponent(session.user.id)}&select=user_id&limit=1`);
    if (!admins?.length) return respond(res, 403, { error: 'This account is not authorized as a league administrator.' });
    return respond(res, 200, { access_token: session.access_token, email: session.user.email, expires_in: session.expires_in });
  } catch (error) {
    return respond(res, 500, { error: error.message || 'Sign-in failed.' });
  }
}

