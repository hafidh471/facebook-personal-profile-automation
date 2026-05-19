import fs from 'node:fs';
import path from 'node:path';

const postsPath = path.resolve('content/posts.json');
const outDir = path.resolve('out');
const outPath = path.join(outDir, 'next-post.txt');

function clean(text) {
  return String(text)
    .replace(/game[- ]changer/gi, 'berguna')
    .replace(/leverage/gi, 'pakai')
    .replace(/seamless/gi, 'lancar')
    .replace(/robust/gi, 'solid')
    .replace(/\s+/g, ' ')
    .trim();
}

const posts = JSON.parse(fs.readFileSync(postsPath, 'utf8'));
if (!Array.isArray(posts) || posts.length === 0) {
  console.error('content/posts.json kosong atau invalid');
  process.exit(1);
}

const index = Math.floor(Date.now() / 86400000) % posts.length;
const text = clean(posts[index]);

fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(outPath, `${text}\n`);

console.log(`DRAFT_READY ${outPath}`);
console.log(text);
