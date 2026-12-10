// Local stand-in for API Gateway + Lambda + DynamoDB + S3, for working on the UI without AWS.
//   npm run dev:api        (listens on http://127.0.0.1:8787, data lives in memory)
//
// The web app's dev mode (config.json with "devMode": true) sends a fake token of the form
// "dev.<base64 claims>"; this server trusts it. It binds to localhost only and is never
// bundled into the Lambda.
//
// Administrators: sign in to the dev app as admin@example.org (or set DEV_ADMIN_EMAILS=a@x.org,b@y.org).
import type { APIGatewayProxyEventV2 } from 'aws-lambda';
import { createServer } from 'node:http';
import type { Settings } from '../src/core.js';
import type { Files } from '../src/files.js';
import { handle } from '../src/handler.js';
import { createMemoryStore } from './memoryStore.js';

const PORT = Number(process.env.PORT ?? 8787);
const ORIGIN = process.env.DEV_ORIGIN ?? 'http://localhost:5173';
const SELF = `http://127.0.0.1:${PORT}`;
const store = createMemoryStore();

const settings: Settings = {
  adminEmails: (process.env.DEV_ADMIN_EMAILS ?? 'admin@example.org').split(',').map((e) => e.trim().toLowerCase()),
  grantOpens: process.env.DEV_GRANT_OPENS ?? null,
  grantCloses: process.env.DEV_GRANT_CLOSES ?? null,
  grantEditsClose: process.env.DEV_GRANT_EDITS_CLOSE ?? null,
  votingOpens: process.env.DEV_VOTING_OPENS ?? null,
  votingCloses: process.env.DEV_VOTING_CLOSES ?? null,
  voteSecret: process.env.DEV_VOTE_SECRET ?? 'dev-only-secret',
  remindersConfigured: false,
};

// Files live in memory; "S3" is two plain endpoints on this server.
const blobs = new Map<string, { data: Buffer; type: string }>();
const files: Files = {
  async createUpload({ key, contentType }) {
    return { url: `${SELF}/dev-upload`, fields: { key, 'Content-Type': contentType } };
  },
  async createDownload(key, filename) {
    return `${SELF}/dev-files?key=${encodeURIComponent(key)}&name=${encodeURIComponent(filename)}`;
  },
  async exists(key) {
    return blobs.has(key);
  },
};

function claimsFrom(header: string | undefined): Record<string, unknown> | undefined {
  const token = header?.replace(/^Bearer\s+/i, '');
  if (!token?.startsWith('dev.')) return undefined;
  try {
    return JSON.parse(decodeURIComponent(Buffer.from(token.slice(4), 'base64').toString('utf8')));
  } catch {
    return undefined;
  }
}

createServer(async (req, res) => {
  const cors = {
    'access-control-allow-origin': ORIGIN,
    'access-control-allow-headers': 'authorization,content-type',
    'access-control-allow-methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS',
    vary: 'origin',
  };
  if (req.method === 'OPTIONS') {
    res.writeHead(204, cors).end();
    return;
  }

  const chunks: Buffer[] = [];
  for await (const c of req) chunks.push(c as Buffer);
  const raw = Buffer.concat(chunks);
  const url = new URL(req.url ?? '/', 'http://localhost');

  // ---- fake S3 (like the real thing, these are authorised by the signed form/link, not by a login)
  if (req.method === 'POST' && url.pathname === '/dev-upload') {
    const form = await new Request('http://localhost/', {
      method: 'POST',
      headers: { 'content-type': String(req.headers['content-type']) },
      body: raw,
    }).formData();
    const key = String(form.get('key') ?? '');
    const file = form.get('file');
    if (!key || !(file instanceof File)) {
      res.writeHead(400, cors).end('bad upload');
      return;
    }
    blobs.set(key, { data: Buffer.from(await file.arrayBuffer()), type: String(form.get('Content-Type') ?? file.type) });
    res.writeHead(204, cors).end();
    return;
  }
  if (req.method === 'GET' && url.pathname === '/dev-files') {
    const blob = blobs.get(url.searchParams.get('key') ?? '');
    if (!blob) {
      res.writeHead(404, cors).end('not found');
      return;
    }
    const name = (url.searchParams.get('name') ?? 'file').replace(/[^\w.\- ]+/g, '_');
    res.writeHead(200, { ...cors, 'content-type': blob.type, 'content-disposition': `attachment; filename="${name}"` }).end(blob.data);
    return;
  }

  // ---- the API
  const isPublic = url.pathname.startsWith('/public/'); // voting: no sign-in needed, like the real API
  const claims = claimsFrom(req.headers.authorization);
  if (!claims && !isPublic) {
    res.writeHead(401, { ...cors, 'content-type': 'application/json' }).end('{"message":"Unauthorized"}');
    return;
  }
  const event = {
    rawPath: url.pathname,
    body: raw.length ? raw.toString('utf8') : undefined,
    isBase64Encoded: false,
    requestContext: { http: { method: req.method, sourceIp: req.socket.remoteAddress }, authorizer: claims ? { jwt: { claims } } : undefined },
  } as unknown as APIGatewayProxyEventV2;

  const out = await handle(event, store, { files, settings });
  res.writeHead(out.statusCode ?? 200, { ...cors, ...(out.headers as Record<string, string>) });
  res.end(out.body);
}).listen(PORT, '127.0.0.1', () => console.log(`Dev API listening on http://127.0.0.1:${PORT} (admins: ${settings.adminEmails.join(', ')})`));
