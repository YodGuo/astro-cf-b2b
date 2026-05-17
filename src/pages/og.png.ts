export const GET: APIRoute = async ({ request }) => {
  const url = new URL(request.url);
  const title = url.searchParams.get('title') ?? 'B2B Manufacturing Solutions';
  const subtitle = url.searchParams.get('subtitle') ?? '';

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <defs>
    <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" style="stop-color:#0f172a"/>
      <stop offset="50%" style="stop-color:#1e293b"/>
      <stop offset="100%" style="stop-color:#0f172a"/>
    </linearGradient>
    <linearGradient id="logo" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" style="stop-color:#3b82f6"/>
      <stop offset="100%" style="stop-color:#8b5cf6"/>
    </linearGradient>
  </defs>
  <rect width="1200" height="630" fill="url(#bg)"/>
  <rect x="80" y="80" width="48" height="48" rx="12" fill="url(#logo)"/>
  <text x="104" y="114" font-family="system-ui,sans-serif" font-size="24" font-weight="700" fill="#fff" text-anchor="middle">B</text>
  <text x="144" y="112" font-family="system-ui,sans-serif" font-size="28" font-weight="500" fill="#94a3b8">B2B Manufacturing</text>
  <text x="80" y="280" font-family="system-ui,sans-serif" font-size="64" font-weight="700" fill="#f8fafc" letter-spacing="-0.5">
    ${escapeXml(title.split('\n')[0] ?? '').slice(0, 60)}
  </text>
  ${subtitle ? `<text x="80" y="340" font-family="system-ui,sans-serif" font-size="28" font-weight="400" fill="#94a3b8">${escapeXml(subtitle).slice(0, 80)}</text>` : ''}
  <text x="1100" y="580" font-family="system-ui,sans-serif" font-size="20" fill="#64748b" text-anchor="end">${escapeXml(url.hostname)}</text>
</svg>`;

  return new Response(svg, {
    headers: {
      'Content-Type': 'image/svg+xml',
      'Cache-Control': 'public, max-age=86400, stale-while-revalidate=604800',
    },
  });
};

function escapeXml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}