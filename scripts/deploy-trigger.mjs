#!/usr/bin/env node
/**
 * Deploy trigger script for Cloudflare Pages. Called by the admin "publish &
 * redeploy" button handler in cms-routes.ts when GITHUB_TOKEN is not
 * configured. This is a backup to GitHub Repository Dispatch.
 *
 * Usage: node scripts/deploy-trigger.mjs
 * Requires: CLOUDFLARE_API_TOKEN, CLOUDFLARE_ACCOUNT_ID, CF_PROJECT_NAME
 *           via environment variables.
 */

const apiToken = process.env.CLOUDFLARE_API_TOKEN;
const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
const projectName = process.env.CF_PROJECT_NAME;

if (!apiToken || !accountId || !projectName) {
  console.error('Missing env: CLOUDFLARE_API_TOKEN, CLOUDFLARE_ACCOUNT_ID, CF_PROJECT_NAME');
  process.exit(1);
}

const url = `https://api.cloudflare.com/client/v4/accounts/${accountId}/pages/projects/${projectName}/deployments`;

try {
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiToken}`,
      'Content-Type': 'application/json',
    },
  });
  const body = await res.json();
  if (res.ok) {
    console.log('Deployment triggered:', body.result?.id || 'ok');
  } else {
    console.error('Deploy failed', JSON.stringify(body, null, 2));
    process.exit(1);
  }
} catch (err) {
  console.error('Deploy request error:', err.message);
  process.exit(1);
}
