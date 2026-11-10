import { getConfig, respond, readJson, sb } from '../../lib/supabase.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return respond(res, 405, { error: 'Method not allowed.' });
  const config = getConfig();
  if (!config) return respond(res, 503, { error: 'Account sign-in is not configured yet.' });
  try {
    const { email, password } = await readJson(req);
    if (!email || !password) return respond(res, 400, { error: 'Enter your email and password.' });
    const response = await fetch(`${config.url}/auth/v1/token?grant_type=password`, {
      method: 'POST', headers: { apikey: config.anon, 'Content-Type': 'application/json' }, body: JSON.stringify({ email: String(email).trim(), password }),
    });
    const result = await response.json();
    if (!response.ok) return respond(res, 401, { error: 'Email or password was not accepted. Check whether email confirmation is required.' });
    const admins = await sb(`/rest/v1/admin_users?user_id=eq.${encodeURIComponent(result.user.id)}&select=user_id&limit=1`);
    return respond(res, 200, { access_token: result.access_token, email: result.user?.email, name: result.user?.user_metadata?.display_name || '', is_admin: !!admins?.length });
  } catch (error) { return respond(res, 500, { error: error.message || 'Sign-in failed.' }); }
}

