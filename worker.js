import { withWorkerEnv } from './lib/vercel-handler-compat.js';
import dataHandler from './api/data.js';
import leaderboardHandler from './api/leaderboard.js';
import leaguesHandler from './api/leagues.js';
import rosterHandler from './api/roster.js';
import adminHandler from './api/admin/manage.js';
import loginHandler from './api/auth/login.js';
import signupHandler from './api/auth/signup.js';
import sessionHandler from './api/auth/session.js';
import squadHandler from './api/fantasy/squad.js';


const SECURITY_HEADERS = {
  'Content-Security-Policy': "default-src 'self'; base-uri 'self'; object-src 'none'; frame-ancestors 'none'; form-action 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' data: blob: https://*.supabase.co; connect-src 'self' https://*.supabase.co; upgrade-insecure-requests",
  'Strict-Transport-Security': 'max-age=31536000',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
};

function applySecurityHeaders(response) {
  const headers = new Headers(response.headers);
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) headers.set(name, value);
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

const routes = new Map([
  ['/api/data', dataHandler],
  ['/api/leaderboard', leaderboardHandler],
  ['/api/leagues', leaguesHandler],
  ['/api/roster', rosterHandler],
  ['/api/admin/manage', adminHandler],
  ['/api/auth/login', loginHandler],
  ['/api/auth/signup', signupHandler],
  ['/api/auth/session', sessionHandler],
  ['/api/fantasy/squad', squadHandler],
]);

function makeNodeRequest(request) {
  const headers = Object.fromEntries(request.headers.entries());
  headers.host = headers.host || new URL(request.url).host;
  const req = {
    method: request.method,
    url: request.url,
    headers,
    async *[Symbol.asyncIterator]() {
      if (!request.body) return;
      const bytes = new Uint8Array(await request.arrayBuffer());
      yield new TextDecoder().decode(bytes);
    },
  };
  return req;
}

function makeNodeResponse() {
  const headers = new Headers();
  let statusCode = 200;
  let body = null;
  let ended = false;
  return {
    get statusCode() { return statusCode; },
    set statusCode(value) { statusCode = Number(value) || 200; },
    setHeader(name, value) { headers.set(name, Array.isArray(value) ? value.join(', ') : String(value)); },
    getHeader(name) { return headers.get(name); },
    end(value = '') { body = value; ended = true; },
    toResponse() {
      if (!ended) return new Response(JSON.stringify({ error: 'API handler did not return a response.' }), {
        status: 500, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
      });
      return new Response(body, { status: statusCode, headers });
    },
  };
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const handler = routes.get(url.pathname);
    if (!handler) {
      if (url.pathname.startsWith('/api/')) {
        return applySecurityHeaders(new Response(JSON.stringify({ error: 'API route not found.' }), {
          status: 404, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
        }));
      }
      return applySecurityHeaders(await env.ASSETS.fetch(request));
    }

    const req = makeNodeRequest(request);
    const res = makeNodeResponse();
    try {
      await withWorkerEnv(env, () => handler(req, res));
      return applySecurityHeaders(res.toResponse());
    } catch (error) {
      const status = Number(error.status) || 500;
      if (error.clearCookie) {
        res.setHeader('Set-Cookie', '__Host-vfl_session=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0');
      }
      return applySecurityHeaders(new Response(JSON.stringify({ error: error.message || 'Request failed.' }), {
        status,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'no-store',
          'X-Content-Type-Options': 'nosniff',
          'Referrer-Policy': 'strict-origin-when-cross-origin',
          ...(res.getHeader('Set-Cookie') ? { 'Set-Cookie': res.getHeader('Set-Cookie') } : {}),
        },
      }));
    }
  },
};
