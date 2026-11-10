import { getConfig, respond, readJson } from '../../lib/supabase.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return respond(res, 405, { error: 'Method not allowed.' });
  const config = getConfig();
  if (!config) return respond(res, 503, { error: 'Account sign-up is not configured yet.' });
  try {
    const { email, password, name } = await readJson(req);
    if (!email || !password) return respond(res, 400, { error: 'Enter your email and password.' });
    if (String(password).length < 8) return respond(res, 400, { error: 'Use a password with at least 8 characters.' });
    const response = await fetch(`${config.url}/auth/v1/signup`, {
      method: 'POST', headers: { apikey: config.anon, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: String(email).trim(), password, data: { display_name: String(name || '').trim().slice(0, 40) } }),
    });
    const result = await response.json();
    if (!response.ok) return respond(res, response.status, { error: result.msg || result.message || result.error_description || 'Could not create that account.' });
    return respond(res, 200, { access_token: result.access_token || null, email: result.user?.email || String(email).trim(), confirmation_required: !result.access_token });
  } catch (error) { return respond(res, 500, { error: error.message || 'Sign-up failed.' }); }
}

