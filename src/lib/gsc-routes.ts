import { Hono } from 'hono';
import { writeAuditAsync } from './audit';

type Variables = {
  admin: { id: string; email: string; name: string };
  ip: string;
};

const gscRoutes = new Hono<{ Bindings: Env; Variables: Variables }>();

interface GscQueryRow {
  query: string;
  clicks: number;
  impressions: number;
  ctr: number;
  position: number;
}

interface GscPageRow {
  keys: string[];
  clicks: number;
  impressions: number;
  ctr: number;
  position: number;
}

async function getAccessToken(env: Env): Promise<string> {
  const clientEmail = env.GSC_CLIENT_EMAIL;
  const privateKey = env.GSC_PRIVATE_KEY?.replace(/\\n/g, '\n');
  if (!clientEmail || !privateKey) throw new Error('GSC credentials not configured');

  const header = { alg: 'RS256', typ: 'JWT' };
  const now = Math.floor(Date.now() / 1000);
  const payload = {
    iss: clientEmail,
    scope: 'https://www.googleapis.com/auth/webmasters.readonly',
    aud: 'https://oauth2.googleapis.com/token',
    exp: now + 3600,
    iat: now,
  };

  const encode = (obj: Record<string, unknown>): string =>
    btoa(JSON.stringify(obj)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

  const headerB64 = encode(header);
  const payloadB64 = encode(payload);
  const signatureInput = `${headerB64}.${payloadB64}`;

  const cryptoKey = await crypto.subtle.importKey(
    'pkcs8',
    pemToArrayBuffer(privateKey),
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign'],
  );

  const sig = await crypto.subtle.sign(
    'RSASSA-PKCS1-v1_5',
    cryptoKey,
    encoder.encode(signatureInput),
  );

  const sigB64 = btoa(String.fromCharCode(...new Uint8Array(sig)))
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

  const jwt = `${headerB64}.${payloadB64}.${sigB64}`;

  const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: jwt,
    }),
  });

  if (!tokenRes.ok) throw new Error(`GSC auth failed: ${await tokenRes.text()}`);
  const tokenData = (await tokenRes.json()) as { access_token: string; expires_in?: number };

  const ttl = Math.min((tokenData.expires_in ?? 3600) - 300, 3000);
  await env.KV.put('gsc:access_token', tokenData.access_token, { expirationTtl: ttl });

  return tokenData.access_token;
}

function pemToArrayBuffer(pem: string): ArrayBuffer {
  const b64 = pem
    .replace(/-----BEGIN PRIVATE KEY-----/, '')
    .replace(/-----END PRIVATE KEY-----/, '')
    .replace(/\s/g, '');
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

async function fetchGscData(accessToken: string, siteUrl: string, days: number): Promise<{
  queries: GscQueryRow[];
  pages: GscPageRow[];
}> {
  const endDate = new Date();
  endDate.setDate(endDate.getDate() - 3);
  const startDate = new Date(endDate);
  startDate.setDate(startDate.getDate() - days);

  const dateRange = {
    startDate: startDate.toISOString().slice(0, 10),
    endDate: endDate.toISOString().slice(0, 10),
  };

  const [queryRes, pageRes] = await Promise.all([
    fetch('https://www.googleapis.com/webmasters/v3/sites/' + encodeURIComponent(siteUrl) + '/searchAnalytics/query', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        ...dateRange,
        dimensions: ['query'],
        rowLimit: 500,
        startRow: 0,
      }),
    }),
    fetch('https://www.googleapis.com/webmasters/v3/sites/' + encodeURIComponent(siteUrl) + '/searchAnalytics/query', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        ...dateRange,
        dimensions: ['page'],
        rowLimit: 200,
        startRow: 0,
      }),
    }),
  ]);

  if (!queryRes.ok || !pageRes.ok) {
    throw new Error(`GSC API error: query=${queryRes.status} page=${pageRes.status}`);
  }

  const queryData = (await queryRes.json()) as { rows?: GscQueryRow[] };
  const pageData = (await pageRes.json()) as { rows?: GscPageRow[] };

  return {
    queries: queryData.rows ?? [],
    pages: pageData.rows ?? [],
  };
}

gscRoutes.post('/sync', async (c) => {
  const admin = c.get('admin');
  const siteUrl = c.env.GSC_SITE_URL;
  if (!siteUrl) return c.json({ error: 'GSC_SITE_URL not configured' }, 503);

  try {
    const token = await getAccessToken(c.env);
    const { queries, pages } = await fetchGscData(token, siteUrl, 28);

    const db = c.env.DB;
    const batch: D1PreparedStatement[] = [];

    for (const q of queries) {
      batch.push(
        db.prepare(
          `INSERT INTO seo_keywords (keyword, url, clicks, impressions, ctr, position, last_updated)
           VALUES (?, 'sitewide', ?, ?, ?, ?, datetime('now'))
           ON CONFLICT(keyword, url) DO UPDATE SET
             clicks = excluded.clicks, impressions = excluded.impressions,
             ctr = excluded.ctr, position = excluded.position,
             last_updated = datetime('now')`,
        ).bind(q.query, q.clicks, q.impressions, q.ctr, q.position),
      );
    }

    for (const p of pages) {
      const url = p.keys?.[0] ?? '';
      if (!url) continue;
      batch.push(
        db.prepare(
          `INSERT INTO seo_page_performance (page_url, clicks, impressions, avg_position, ctr, last_updated)
           VALUES (?, ?, ?, ?, ?, datetime('now'))
           ON CONFLICT(page_url) DO UPDATE SET
             clicks = excluded.clicks, impressions = excluded.impressions,
             avg_position = excluded.avg_position, ctr = excluded.ctr,
             last_updated = datetime('now')`,
        ).bind(url, p.clicks, p.impressions, p.position, p.ctr),
      );
    }

    await db.batch(batch);

    writeAuditAsync(c.env.DB, {
      adminEmail: admin.email,
      action: 'settings.update',
      targetType: 'system',
      detail: { gscSync: true, keywords: queries.length, pages: pages.length },
      ip: c.get('ip'),
    }, c.executionCtx);

    return c.json({ success: true, keywords: queries.length, pages: pages.length });
  } catch (err) {
    return c.json({ error: `GSC sync failed: ${err}` }, 500);
  }
});

gscRoutes.get('/status', async (c) => {
  const siteUrl = c.env.GSC_SITE_URL;
  const hasCreds = !!(c.env.GSC_CLIENT_EMAIL && c.env.GSC_PRIVATE_KEY);

  const [kwCount, pageCount] = await Promise.all([
    c.env.DB.prepare('SELECT COUNT(*) AS n FROM seo_keywords').first<{ n: number }>(),
    c.env.DB.prepare('SELECT COUNT(*) AS n FROM seo_page_performance').first<{ n: number }>(),
  ]);

  return c.json({
    configured: hasCreds && !!siteUrl,
    siteUrl: siteUrl ?? null,
    keywordCount: kwCount?.n ?? 0,
    pageCount: pageCount?.n ?? 0,
  });
});

export { gscRoutes };
