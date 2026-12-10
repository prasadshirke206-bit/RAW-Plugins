'use strict';

const SITE = 'https://mangak.io';
const API = 'https://api.mangak.io';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

async function requestText(url, referer) {
  const response = await fetch(url, { headers: { 'User-Agent': UA, 'Referer': referer || SITE + '/' } });
  if (!response.ok) throw new Error('MangaK HTTP ' + response.status);
  return await response.text();
}

async function requestJson(url) {
  const response = await fetch(url, { headers: { 'User-Agent': UA, 'Accept': 'application/json' } });
  if (!response.ok) throw new Error('MangaK API HTTP ' + response.status);
  return await response.json();
}

function findKey(root, names, wantedType, depth) {
  if (!root || typeof root !== 'object' || (depth || 0) > 6) return null;
  const keys = Object.keys(root);
  for (let i = 0; i < keys.length; i++) {
    const value = root[keys[i]];
    if (names.indexOf(keys[i]) >= 0 && (wantedType === 'object' ? value && !Array.isArray(value) && typeof value === 'object' : Array.isArray(value))) return value;
    const found = findKey(value, names, wantedType, (depth || 0) + 1);
    if (found) return found;
  }
  return null;
}

function parseNextData(html) {
  const match = String(html || '').match(/<script[^>]+id=["']__NEXT_DATA__["'][^>]*>([\s\S]*?)<\/script>/i);
  if (!match) throw new Error('MangaK Next.js payload missing');
  return JSON.parse(match[1]);
}

function normalizeTitle(value) {
  return String(value || '').toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
}

function titleScore(left, right) {
  const a = normalizeTitle(left), b = normalizeTitle(right);
  if (!a || !b) return 0;
  if (a === b) return 1;
  if (a.indexOf(b) >= 0 || b.indexOf(a) >= 0) return 0.9;
  const aa = a.split(' ').filter(x => x.length > 1);
  const bb = b.split(' ').filter(x => x.length > 1);
  const common = aa.filter(x => bb.indexOf(x) >= 0).length;
  return common / Math.max(aa.length, bb.length, 1);
}

async function search({ query }) {
  const clean = String(query || '').trim();
  if (!clean) return [];
  const json = await requestJson(API + '/titles/search?q=' + encodeURIComponent(clean) + '&page=1&limit=50');
  const container = json.data || json;
  const items = container.items || container.results || [];
  return items.map(item => ({
    id: String(item.id || ''), title: String(item.name || item.title || ''),
    coverUrl: String(item.cover || item.coverUrl || ''), description: '', slug: String(item.slug || '')
  })).filter(item => item.id && item.title);
}

async function resolveSlug(id, title) {
  const query = String(title || '').trim();
  if (!query) throw new Error('MangaK needs a title to resolve the page URL');
  const results = await search({ query });
  const match = results.map(item => ({ item, score: titleScore(query, item.title) })).sort((a, b) => b.score - a.score)[0];
  if (!match || match.score < 0.35 || !match.item.slug) throw new Error('MangaK could not restore the manga page slug');
  if (String(id || '') && String(match.item.id) !== String(id) && titleScore(query, match.item.title) < 0.8) {
    throw new Error('MangaK title-to-ID match was not reliable');
  }
  return match.item.slug;
}

async function getDetails({ id, title }) {
  const slug = await resolveSlug(id, title);
  const mangaUrl = /^https?:\/\//i.test(slug) ? slug : SITE + '/' + String(slug).replace(/^\//, '');
  const next = parseNextData(await requestText(mangaUrl, SITE + '/'));
  const props = next && next.props && next.props.pageProps;
  const manga = props && (props.initialManga || props.manga || (props.data && props.data.manga));
  if (!manga || !manga.id || manga.cv == null) throw new Error('MangaK details response lacks chapter index identity');
  const chapterJson = await requestJson(API + '/titles/' + encodeURIComponent(String(manga.id)) + '/chapters?cv=' + encodeURIComponent(String(manga.cv)));
  const chapterContainer = chapterJson.data || chapterJson;
  const chapterItems = chapterContainer.chapters || chapterContainer.items || chapterContainer.results || [];
  const chapters = chapterItems.map(chapter => {
    const url = chapter.url || chapter.chapter_url || chapter.href || chapter.slug || '';
    const fullUrl = url ? new URL(url, SITE + '/').toString() : '';
    if (!fullUrl) return null;
    const number = chapter.chapter_number != null ? chapter.chapter_number : (chapter.number != null ? chapter.number : '');
    return { id: fullUrl, title: String(chapter.name || chapter.title || ''), number: String(number) };
  }).filter(Boolean);
  const genres = (manga.genres || []).map(item => String(item && (item.name || item) || '')).filter(Boolean);
  return {
    id: String(id || manga.id), title: String(manga.name || ''), description: String(manga.summary || ''),
    coverUrl: String(manga.cover || ''), mediaType: 'manga', sourceId: 'mangak', genres, chapters
  };
}

async function getChapterPages({ chapterId }) {
  const chapterUrl = String(chapterId || '').trim();
  if (!/^https:\/\/([a-z0-9-]+\.)?mangak\.io\//i.test(chapterUrl)) {
    throw new Error('MangaK chapter URL is not available; refresh manga details first');
  }
  const next = parseNextData(await requestText(chapterUrl, SITE + '/'));
  const props = next && next.props && next.props.pageProps;
  if (!props) throw new Error('MangaK chapter pageProps missing');
  const chapter = props.initialChapter || props.chapter || props.chapterData ||
    (props.data && (props.data.initialChapter || props.data.chapter)) ||
    findKey(props, ['initialChapter', 'chapterData', 'chapter'], 'object', 0);
  const images = (chapter && (chapter.Images || chapter.images || chapter.pages)) ||
    props.images || findKey(chapter, ['Images', 'images', 'pages'], 'array', 0) ||
    findKey(props, ['Images', 'images', 'pages'], 'array', 0);
  if (!Array.isArray(images)) throw new Error('MangaK chapter image list missing');
  return images.map(value => {
    const raw = typeof value === 'string' ? value : value && (value.url || value.src || value.image || value.path || value.imageUrl || value.original);
    if (!raw || /^data:/i.test(raw)) return '';
    try { return new URL(String(raw), chapterUrl).toString(); } catch (_) { return ''; }
  }).filter(value => /^https?:\/\//i.test(value));
}

module.exports = { search, getDetails, getChapterPages };
