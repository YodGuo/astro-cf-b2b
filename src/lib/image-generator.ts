export async function generateArticleImage(
  prompt: string,
  articleSlug: string,
  env: Env,
): Promise<string | null> {
  if (env.TONGYI_API_KEY) {
    try {
      const url = await generateWithTongyi(prompt, env.TONGYI_API_KEY);
      if (url) return await uploadToR2(url, articleSlug, env);
    } catch {
      // fall through
    }
  }

  if (env.UNSPLASH_ACCESS_KEY) {
    try {
      const url = await searchUnsplash(prompt, env.UNSPLASH_ACCESS_KEY);
      if (url) return await uploadToR2(url, articleSlug, env);
    } catch {
      // fall through
    }
  }

  return null;
}

async function generateWithTongyi(prompt: string, apiKey: string): Promise<string | null> {
  const res = await fetch(
    'https://dashscope.aliyuncs.com/api/v1/services/aigc/text2image/image-synthesis',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: 'wanx-v1',
        input: {
          prompt: `Industrial B2B professional photo: ${prompt}`,
          negative_prompt: 'text, watermark, logo, person face, cartoon',
        },
        parameters: { size: '1024*1024', n: 1 },
      }),
    },
  );

  if (!res.ok) return null;
  const data = (await res.json()) as {
    output?: { results?: { url?: string }[] };
  };
  return data.output?.results?.[0]?.url ?? null;
}

async function searchUnsplash(prompt: string, accessKey: string): Promise<string | null> {
  const terms = extractSearchTerms(prompt);
  const res = await fetch(
    `https://api.unsplash.com/search/photos?query=${encodeURIComponent(terms)}&per_page=1&orientation=landscape`,
    { headers: { Authorization: `Client-ID ${accessKey}` } },
  );

  if (!res.ok) return null;
  const data = (await res.json()) as {
    results?: { urls?: { regular?: string } }[];
  };
  return data.results?.[0]?.urls?.regular ?? null;
}

async function uploadToR2(imageUrl: string, articleSlug: string, env: Env): Promise<string> {
  const res = await fetch(imageUrl);
  if (!res.ok) throw new Error(`Failed to fetch image: ${res.status}`);
  const buffer = await res.arrayBuffer();
  const fileName = `ai-generated/${articleSlug}-${Date.now()}.webp`;

  await env.R2.put(fileName, buffer, {
    httpMetadata: {
      contentType: 'image/webp',
      cacheControl: 'public, max-age=31536000',
    },
  });

  return `${env.R2_PUBLIC_URL}/${fileName}`;
}

function extractSearchTerms(prompt: string): string {
  const words = prompt
    .replace(/[^a-zA-Z0-9 ]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 2)
    .slice(0, 3);
  return words.join(' ') || 'industrial manufacturing';
}
