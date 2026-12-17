import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { stat, readFile } from 'node:fs/promises';

import adminManage from './api/admin/manage.js';
import authLogin from './api/auth/login.js';
import authSession from './api/auth/session.js';
import authSignup from './api/auth/signup.js';
import data from './api/data.js';
import fantasySquad from './api/fantasy/squad.js';
import leaderboard from './api/leaderboard.js';
import leagues from './api/leagues.js';
import roster from './api/roster.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, 'public');

const apiRoutes = {
  '/api/admin/manage': adminManage,
  '/api/auth/login': authLogin,
  '/api/auth/session': authSession,
  '/api/auth/signup': authSignup,
  '/api/data': data,
  '/api/fantasy/squad': fantasySquad,
  '/api/leaderboard': leaderboard,
  '/api/leagues': leagues,
  '/api/roster': roster,
};

const mimeTypes = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
};

const securityHeaders = {
  'Content-Security-Policy': "default-src 'self'; base-uri 'self'; object-src 'none'; frame-ancestors 'none'; form-action 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' data: blob: https://*.supabase.co; connect-src 'self' https://*.supabase.co; upgrade-insecure-requests",
  'Strict-Transport-Security': 'max-age=31536000',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
};

function applySecurityHeaders(res) {
  for (const [name, value] of Object.entries(securityHeaders)) {
    res.setHeader(name, value);
  }
}

function sendJson(res, status, body) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(JSON.stringify(body));
}

async function serveStatic(req, res, pathname) {
  let decodedPath;

  try {
    decodedPath = decodeURIComponent(pathname);
  } catch {
    return sendJson(res, 400, { error: 'Invalid URL.' });
  }

  if (decodedPath.includes('\0')) {
    return sendJson(res, 400, { error: 'Invalid URL.' });
  }

  const relativePath = decodedPath === '/'
    ? 'index.html'
    : decodedPath.replace(/^\/+/, '');

  const requestedPath = path.resolve(PUBLIC_DIR, relativePath);

  if (
    requestedPath !== PUBLIC_DIR &&
    !requestedPath.startsWith(PUBLIC_DIR + path.sep)
  ) {
    return sendJson(res, 403, { error: 'Forbidden.' });
  }

  const candidates = [
    requestedPath,
    `${requestedPath}.html`,
    path.join(requestedPath, 'index.html'),
  ];

  let filePath = null;

  for (const candidate of candidates) {
    try {
      const info = await stat(candidate);
      if (info.isFile()) {
        filePath = candidate;
        break;
      }
    } catch {
      // Try the next clean-URL candidate.
    }
  }

  if (!filePath) {
    return sendJson(res, 404, { error: 'Page not found.' });
  }

  try {
    const content = await readFile(filePath);
    const extension = path.extname(filePath).toLowerCase();

    res.writeHead(200, {
      'Content-Type': mimeTypes[extension] || 'application/octet-stream',
      'Content-Length': content.length,
      'Cache-Control': extension === '.html'
        ? 'no-cache'
        : 'public, max-age=3600',
    });

    if (req.method === 'HEAD') {
      return res.end();
    }

    return res.end(content);
  } catch {
    return sendJson(res, 500, { error: 'Unable to serve this file.' });
  }
}

const server = http.createServer(async (req, res) => {
  applySecurityHeaders(res);

  let url;

  try {
    url = new URL(req.url, 'http://localhost');
  } catch {
    return sendJson(res, 400, { error: 'Invalid request URL.' });
  }

  const pathname = url.pathname.replace(/\/+$/, '') || '/';

  if (pathname.startsWith('/api/')) {
    const handler = apiRoutes[pathname];

    if (!handler) {
      return sendJson(res, 404, { error: 'API route not found.' });
    }

    try {
      return await handler(req, res);
    } catch (error) {
      console.error('API error:', error);
      if (!res.headersSent) {
        return sendJson(res, 500, { error: 'Internal server error.' });
      }
      return res.end();
    }
  }

  if (!['GET', 'HEAD'].includes(req.method)) {
    return sendJson(res, 405, { error: 'Method not allowed.' });
  }

  return serveStatic(req, res, pathname);
});

const PORT = Number(process.env.PORT) || 3000;

server.listen(PORT, '0.0.0.0', () => {
  console.log(`VFL server is running on port ${PORT}`);
});
