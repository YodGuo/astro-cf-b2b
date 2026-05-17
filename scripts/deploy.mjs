#!/usr/bin/env node
/**
 * 一键部署脚本：导出内容 → 构建 → Pagefind 索引 → 部署 Pages → 部署 Consumer Worker
 *
 * 用法：
 *   node scripts/deploy.mjs              # 完整部署
 *   node scripts/deploy.mjs --skip-build # 跳过构建（已构建过时使用）
 *
 * 环境变量：
 *   CLOUDFLARE_API_TOKEN  - Cloudflare API 令牌
 *   CLOUDFLARE_ACCOUNT_ID - Cloudflare 账户 ID
 *   CF_PROJECT_NAME       - Cloudflare Pages 项目名称
 *   PUBLIC_SITE_URL       - 站点公开 URL
 */

import { execFileSync, execSync } from 'node:child_process';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');
const isWin = process.platform === 'win32';
const skipBuild = process.argv.includes('--skip-build');

function run(cmd, args = [], opts = {}) {
  const label = `${cmd} ${args.join(' ')}`;
  console.log(`\n▶ ${label}`);
  try {
    execFileSync(cmd, args, {
      cwd: ROOT,
      encoding: 'utf-8',
      stdio: 'inherit',
      shell: isWin,
      ...opts,
    });
    console.log(`✓ ${label} 完成`);
  } catch (err) {
    console.error(`✗ ${label} 失败`);
    process.exit(1);
  }
}

function runNpm(script) {
  const npm = isWin ? 'npm.cmd' : 'npm';
  run(npm, ['run', script]);
}

function checkEnv(...vars) {
  const missing = vars.filter((v) => !process.env[v]);
  if (missing.length > 0) {
    console.error(`缺少环境变量: ${missing.join(', ')}`);
    process.exit(1);
  }
}

console.log('═══════════════════════════════════════');
console.log('  B2B Site 一键部署 v3.4.2');
console.log('═══════════════════════════════════════');

if (!skipBuild) {
  checkEnv('CLOUDFLARE_API_TOKEN', 'CLOUDFLARE_ACCOUNT_ID');
  runNpm('export-content:remote');
  runNpm('build');
  run('npx', ['pagefind', '--site', 'dist/client']);
}

checkEnv('CLOUDFLARE_API_TOKEN', 'CLOUDFLARE_ACCOUNT_ID', 'CF_PROJECT_NAME');

const projectName = process.env.CF_PROJECT_NAME;
run('npx', ['wrangler', 'pages', 'deploy', 'dist', '--project-name', projectName]);

console.log('\n▶ 部署 Consumer Worker');
try {
  execSync('npm ci', { cwd: resolve(ROOT, 'workers/consumer'), stdio: 'inherit', shell: isWin });
  execSync('npx wrangler deploy', { cwd: resolve(ROOT, 'workers/consumer'), stdio: 'inherit', shell: isWin });
  console.log('✓ Consumer Worker 部署完成');
} catch (err) {
  console.error('✗ Consumer Worker 部署失败');
  process.exit(1);
}

console.log('\n═══════════════════════════════════════');
console.log('  部署完成！');
console.log('═══════════════════════════════════════');