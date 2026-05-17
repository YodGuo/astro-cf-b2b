import fs from 'fs';
import path from 'path';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const archiver = await import('archiver');
const { default: archiverDefault } = archiver;

const packageJson = require('../package.json');
const version = packageJson.version;
const outputDir = './releases';
const outputFilename = `b2b-site-v${version}.zip`;

const ignorePatterns = [
  'node_modules',
  'dist',
  '.output',
  '.astro',
  '.wrangler',
  '.git',
  '.github',
  'releases',
  '.dev.vars',
  '.env',
  '.env.local',
  'npm-debug.log*',
  '.DS_Store',
  'Thumbs.db',
  '*.tsbuildinfo',
  'pagefind',
  '.claude',
  'src/data/content-export.json',
];

function shouldIgnore(filepath) {
  const basename = path.basename(filepath);
  return ignorePatterns.some(pattern => {
    if (pattern.includes('*')) {
      const regex = new RegExp('^' + pattern.replace(/\*/g, '.*') + '$');
      return regex.test(basename);
    }
    return basename === pattern;
  });
}

async function main() {
  if (!fs.existsSync(outputDir)) {
    fs.mkdirSync(outputDir, { recursive: true });
  }

  const output = fs.createWriteStream(path.join(outputDir, outputFilename));
  const archive = archiverDefault('zip', { zlib: { level: 9 } });

  archive.on('error', (err) => {
    throw err;
  });

  archive.pipe(output);

  async function addDirectory(dir, basePath = '') {
    const files = fs.readdirSync(dir);
    for (const file of files) {
      const fullPath = path.join(dir, file);
      const relativePath = basePath ? path.join(basePath, file) : file;

      if (shouldIgnore(file)) {
        continue;
      }

      const stat = fs.statSync(fullPath);
      if (stat.isDirectory()) {
        await addDirectory(fullPath, relativePath);
      } else {
        archive.file(fullPath, { name: relativePath });
      }
    }
  }

  await addDirectory('.');

  await archive.finalize();
  console.log(`Successfully created ${outputFilename} in ${outputDir}`);
}

main().catch(err => {
  console.error('Error:', err);
  process.exit(1);
});