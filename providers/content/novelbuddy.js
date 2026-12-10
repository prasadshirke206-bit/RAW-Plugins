'use strict';

const API = 'https://api.novelbuddy.me';
const SITE = 'https://novelbuddy.me';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

async function api(path) {
  const url = /^https?:\/\//i.test(path) ? path : API + path;
  const response = await fetch(url, {
    headers: { 'User-Agent': UA, 'Referer': SITE + '/', 'Accept': 'application/json' }
  });
  if (!response.ok) throw new Error('NovelBuddy API HTTP ' + response.status);
  const payload = await response.json();
  if (payload && payload.success === false) throw new Error(String(payload.message || 'NovelBuddy API rejected request'));
  return payload && Object.prototype.hasOwnProperty.call(payload, 'data') ? payload.data : payload;
}

function stripHtml(value) {
  if (!value) return '';
  return String(value)
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(?:p|div|h1|h2|h3|h4)>/gi, '\n\n')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ').replace(/&lt;/gi, '<').replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"').replace(/&#0?39;/gi, "'").replace(/&amp;/gi, '&')
    .replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]{2,}/g, ' ').trim();
}

function itemModel(item) {
  if (!item) return null;
  const id = String(item.id != null ? item.id : (item.slug || '')).trim();
  const title = String(item.name || '').trim();
  if (!id || !title) return null;
  return { id, title, description: stripHtml(item.summary), coverUrl: String(item.cover || ''), mediaType: 'novel', sourceId: 'novelbuddy' };
}

async function search({ query, page }) {
  const clean = String(query || '').trim();
  if (!clean) return [];
  const response = await api('/titles/search?page=' + Math.max(1, Number(page) || 1) + '&limit=24&sort=views&q=' + encodeURIComponent(clean));
  const items = response && response.items || [];
  return items.map(itemModel).filter(Boolean);
}

async function getPopularNovels({ page }) {
  const response = await api('/titles/search?page=' + Math.max(1, Number(page) || 1) + '&limit=24&sort=views');
  return (response && response.items || []).map(itemModel).filter(Boolean);
}

async function getLatestNovels({ page }) {
  const response = await api('/titles/search?page=' + Math.max(1, Number(page) || 1) + '&limit=24&sort=latest');
  return (response && response.items || []).map(itemModel).filter(Boolean);
}

async function getDetailsBase({ id }) {
  const clean = String(id || '').trim();
  if (!clean) throw new Error('NovelBuddy title ID is required');
  let detail = null;
  const direct = clean.startsWith('/titles/') ? clean : '/titles/' + clean;
  try {
    const response = await api(direct);
    detail = response && (response.title || response);
  } catch (_) {}
  if (!detail) {
    const titlePath = clean.replace(/^\/titles\//, '').split('/').filter(Boolean).pop() || clean;
    const extractedId = titlePath.split('-')[0];
    if (extractedId && extractedId !== clean) {
      try {
        const response = await api('/titles/' + encodeURIComponent(extractedId));
        detail = response && (response.title || response);
      } catch (_) {}
    }
  }
  if (!detail) {
    const slug = clean.split('/').filter(Boolean).pop().toLowerCase().replace(/[^a-z0-9-]/g, '');
    if (slug) {
      const response = await api('/titles/by-slug/' + encodeURIComponent(slug) + '?include=details');
      detail = response && (response.title || response);
    }
  }
  if (!detail) throw new Error('NovelBuddy title details unavailable');
  const idValue = String(detail.id != null ? detail.id : (detail.slug || clean));
  const genres = (detail.genres || []).map(item => String(item && item.name || '')).filter(Boolean);
  const authors = (detail.authors || []).map(item => String(item && item.name || '')).filter(Boolean);
  const summary = stripHtml(detail.summary);
  return {
    id: clean, title: String(detail.name || ''), description: (authors.length ? 'Author: ' + authors.join(', ') + '\n\n' : '') + summary,
    coverUrl: String(detail.cover || ''), mediaType: 'novel', sourceId: 'novelbuddy',
    status: String(detail.status || '').toUpperCase(), author: authors.join(', '), genres,
    providerTitleId: idValue
  };
}

async function getChapters({ id, providerTitleId }) {
  const clean = String(providerTitleId || id || '').trim().replace(/^\/titles\//, '').replace(/\/$/, '');
  const rawId = clean.split('-')[0];
  const response = await api('/titles/' + encodeURIComponent(rawId) + '/chapters?limit=500');
  const items = response && (response.chapters || response.items) || [];
  return items.slice().sort((a, b) => Number(a.number || 0) - Number(b.number || 0)).map((chapter, index) => {
    const chapterId = String(chapter.id != null ? chapter.id : '').trim();
    if (!chapterId) return null;
    const number = chapter.number == null ? String(index + 1) : String(chapter.number);
    const fullId = chapterId.indexOf('/') >= 0 ? chapterId.replace(/^\//, '') : 'titles/' + rawId + '/chapters/' + chapterId;
    return { id: fullId, title: String(chapter.name || ('Chapter ' + number)).trim(), number };
  }).filter(Boolean);
}

async function getDetails(args) {
  const details = await getDetailsBase(args);
  const chapters = await getChapters({ id: details.id, providerTitleId: details.providerTitleId });
  delete details.providerTitleId;
  details.chapters = chapters;
  return details;
}

async function getChapterContent({ chapterId }) {
  const clean = String(chapterId || '').trim().replace(/^\//, '').replace(/\/$/, '');
  if (!clean) throw new Error('NovelBuddy chapter ID required');
  const path = clean.startsWith('titles/') ? '/' + clean : '/' + clean;
  const response = await api(path);
  const chapter = response && (response.chapter || response);
  if (!chapter || !chapter.content) throw new Error('NovelBuddy chapter content unavailable');
  return { title: String(chapter.name || 'Chapter').trim(), content: stripHtml(chapter.content) };
}

module.exports = { search, getPopularNovels, getLatestNovels, getDetails, getDetailsBase, getChapters, getChapterContent };
