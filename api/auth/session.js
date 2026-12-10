import { getConfig, respond, readJson, requireUser, sb, setSessionCookie, clearSessionCookie, exchangeLegacyToken, requireSameOrigin } from '../../lib/vercel-handler-compat.js';

export default async function handler(req, res) {
  if (req.method === 'DELETE') {
    try { requireSameOrigin(req); } catch (error) { return respond(res, 403, { error: error.message }); }
    clearSessionCookie(res);
    return respond(res, 200, { authenticated: false });
  }
  if (!getConfig()) return respond(res, 503, { error: 'Account service is not configured.' });
  try {
    let user;
    if (req.method === 'POST') {
      requireSameOrigin(req);
      const legacyToken = String((await readJson(req, 8192)).access_token || '');
      user = await exchangeLegacyToken(req, res, legacyToken);
    } else if (req.method === 'GET') {
      user = await requireUser(req, res);
    } else return respond(res, 405, { error: 'Method not allowed.' });
    const admins = await sb(`/rest/v1/admin_users?user_id=eq.${encodeURIComponent(user.id)}&select=user_id&limit=1`);
    return respond(res, 200, { authenticated: true, email: user.email, name: user.user_metadata?.display_name || '', is_admin: !!admins?.length });
  } catch (error) {
    return respond(res, error.status || 401, { error: error.message || 'Session is unavailable.' });
  }
}
