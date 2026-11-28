import fs from 'fs';
import path from 'path';

const QUEUE_PATH = path.resolve('_scheduled/queue.json');
const SITEMAP_PATH = path.resolve('sitemap.xml');
const SEARCH_INDEX_PATH = path.resolve('search-index.json');

function setOutput(key, val) {
  if (process.env.GITHUB_OUTPUT) {
    fs.appendFileSync(process.env.GITHUB_OUTPUT, `${key}=${val}\n`);
  }
}

if (!fs.existsSync(QUEUE_PATH)) {
  console.log('[EzScheduler] No _scheduled/queue.json found. Nothing to publish.');
  setOutput('published_count', '0');
  process.exit(0);
}

let queue = [];
try {
  queue = JSON.parse(fs.readFileSync(QUEUE_PATH, 'utf8'));
  if (!Array.isArray(queue)) queue = [];
} catch (e) {
  console.error('[EzScheduler] Invalid queue.json:', e.message);
  setOutput('published_count', '0');
  process.exit(0);
}

const now = Date.now();
const due = [];
const remaining = [];

for (const item of queue) {
  const publishMs = new Date(item.publishAt || 0).getTime();
  if (!isNaN(publishMs) && publishMs <= now) {
    due.push(item);
  } else {
    remaining.push(item);
  }
}

if (due.length === 0) {
  console.log(`[EzScheduler] ${remaining.length} post(s) scheduled for future dates. 0 due right now.`);
  setOutput('published_count', '0');
  process.exit(0);
}

let publishedCount = 0;
let searchIndex = [];
if (fs.existsSync(SEARCH_INDEX_PATH)) {
  try { searchIndex = JSON.parse(fs.readFileSync(SEARCH_INDEX_PATH, 'utf8')) || []; } catch (_) {}
}
let sitemapXml = fs.existsSync(SITEMAP_PATH) ? fs.readFileSync(SITEMAP_PATH, 'utf8') : '';

for (const post of due) {
  const srcFile = path.resolve('_scheduled/posts', post.slug, 'index.html');
  const destDir = path.resolve('articles', post.slug);
  const destFile = path.join(destDir, 'index.html');

  if (!fs.existsSync(srcFile)) {
    console.warn(`[EzScheduler] Scheduled HTML missing for ${post.slug}, skipping.`);
    continue;
  }

  fs.mkdirSync(destDir, { recursive: true });
  fs.copyFileSync(srcFile, destFile);
  fs.rmSync(path.dirname(srcFile), { recursive: true, force: true });
  console.log(`[EzScheduler] ✅ Published: articles/${post.slug}/index.html`);
  publishedCount++;

  // Update search-index.json
  if (post.url && !searchIndex.some(x => x.u === post.url)) {
    searchIndex.unshift({
      t: post.title || post.slug,
      u: post.url,
      c: post.category || '',
      d: new Date().toISOString().slice(0, 10)
    });
  }

  // Append to sitemap.xml if missing
  if (sitemapXml && post.url && !sitemapXml.includes(post.url) && sitemapXml.includes('</urlset>')) {
    const entry = `  <url>\n    <loc>${post.url}</loc>\n    <lastmod>${new Date().toISOString().slice(0, 10)}</lastmod>\n    <changefreq>weekly</changefreq>\n    <priority>0.8</priority>\n  </url>\n</urlset>`;
    sitemapXml = sitemapXml.replace('</urlset>', entry);
  }
}

fs.writeFileSync(QUEUE_PATH, JSON.stringify(remaining, null, 2), 'utf8');
if (searchIndex.length > 0) {
  fs.writeFileSync(SEARCH_INDEX_PATH, JSON.stringify(searchIndex), 'utf8');
}
if (sitemapXml) {
  fs.writeFileSync(SITEMAP_PATH, sitemapXml, 'utf8');
}

console.log(`[EzScheduler] Done! Published ${publishedCount} post(s). Remaining in queue: ${remaining.length}`);
setOutput('published_count', String(publishedCount));
