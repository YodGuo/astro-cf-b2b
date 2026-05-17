#!/usr/bin/env node
/**
 * 项目初始化脚本：引导完成首次搭建所需的所有步骤
 *
 * 用法：
 *   node scripts/setup.mjs
 *
 * 功能：
 *   1. 检查 Node.js 版本
 *   2. 安装依赖
 *   3. 创建 .dev.vars（交互式填写）
 *   4. 初始化本地 D1 数据库
 *   5. 导入种子数据
 *   6. 导出内容 JSON
 */

import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createInterface } from 'node:readline';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');
const isWin = process.platform === 'win32';

function run(cmd, args = [], opts = {}) {
  const label = `${cmd} ${args.join(' ')}`;
  console.log(`\n▶ ${label}`);
  execFileSync(cmd, args, {
    cwd: ROOT,
    encoding: 'utf-8',
    stdio: 'inherit',
    shell: isWin,
    ...opts,
  });
  console.log(`✓ 完成`);
}

function ask(question) {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((resolve) => {
    rl.question(question, (answer) => {
      rl.close();
      resolve(answer.trim());
    });
  });
}

async function main() {
  console.log('═══════════════════════════════════════');
  console.log('  B2B Site 项目初始化向导 v3.4.2');
  console.log('═══════════════════════════════════════\n');

  const nodeVersion = process.versions.node;
  const major = parseInt(nodeVersion.split('.')[0], 10);
  if (major < 22) {
    console.error(`需要 Node.js 22+，当前版本: ${nodeVersion}`);
    process.exit(1);
  }
  console.log(`✓ Node.js ${nodeVersion}`);

  const npm = isWin ? 'npm.cmd' : 'npm';
  const wrangler = resolve(ROOT, 'node_modules', '.bin', isWin ? 'wrangler.cmd' : 'wrangler');

  if (!existsSync(resolve(ROOT, 'node_modules'))) {
    console.log('\n安装依赖...');
    run(npm, ['install']);
  } else {
    console.log('✓ 依赖已安装');
  }

  const devVarsPath = resolve(ROOT, '.dev.vars');
  if (!existsSync(devVarsPath)) {
    console.log('\n创建 .dev.vars 文件...');
    const examplePath = resolve(ROOT, '.dev.vars.example');
    if (existsSync(examplePath)) {
      const example = readFileSync(examplePath, 'utf-8');
      writeFileSync(devVarsPath, example, 'utf-8');
      console.log('✓ 已从 .dev.vars.example 创建 .dev.vars');
      console.log('⚠ 请编辑 .dev.vars 填写必要的环境变量（至少填写 BETTER_AUTH_SECRET）');
    } else {
      const secret = Array.from({ length: 32 }, () =>
        'abcdefghijklmnopqrstuvwxyz0123456789'[Math.floor(Math.random() * 36)],
      ).join('');
      writeFileSync(devVarsPath, `BETTER_AUTH_SECRET=${secret}\n`, 'utf-8');
      console.log('✓ 已创建 .dev.vars（含随机 BETTER_AUTH_SECRET）');
    }
  } else {
    console.log('✓ .dev.vars 已存在');
  }

  console.log('\n初始化本地 D1 数据库...');
  run(wrangler, ['d1', 'execute', 'DB', '--local', '--file=./migrations/consolidated.sql']);

  const seedFiles = [
    'scripts/seed/dev-admin.sql',
    'scripts/seed/dev-content.sql',
    'scripts/seed/dev-comments.sql',
    'scripts/seed/dev-settings.sql',
  ];

  console.log('\n导入种子数据...');
  for (const seedFile of seedFiles) {
    if (existsSync(resolve(ROOT, seedFile))) {
      run(wrangler, ['d1', 'execute', 'DB', '--local', `--file=./${seedFile}`]);
    }
  }

  console.log('\n导出内容 JSON...');
  run(npm, ['run', 'export-content']);

  console.log('\n═══════════════════════════════════════');
  console.log('  初始化完成！');
  console.log('');
  console.log('  启动开发服务器:');
  console.log('    npm run dev');
  console.log('    → http://localhost:4321');
  console.log('    → 管理后台: http://localhost:4321/admin/login');
  console.log('');
  console.log('  种子管理员账号:');
  console.log('    admin@b2b.local / admin123');
  console.log('═══════════════════════════════════════');
}

main().catch((err) => {
  console.error('初始化失败:', err.message);
  process.exit(1);
});