'use strict';

const cheerio = require('cheerio');

const BASE_URL = 'https://w15.mangafreak.net';
const USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

async function getHtml(url) {
  const response = await fetch(url, {
    method: 'GET',
    headers: { 'User-Agent': USER_AGENT, 'Referer': BASE_URL + '/' }
  });
  if (!response.ok) throw new Error('MangaFreak HTTP ' + response.status);
  return await response.text();
}

function absoluteUrl(value, base) {
  if (!value) return '';
  try { return new URL(value, base || BASE_URL).toString(); } catch (_) { return ''; }
}

function parseDate(value) {
  const match = String(value || '').trim().match(/^(\d{4})\/(\d{1,2})\/(\d{1,2})$/);
  if (!match) return '';
  return match[1] + '-' + match[2].padStart(2, '0') + '-' + match[3].padStart(2, '0');
}

function parseChapterNumber(name) {
  const match = String(name || '').match(/(\d+)(\.\d+|[a-i]+\b)?/i);
  if (!match) return '-1';
  if (!match[2] || match[2].startsWith('.')) return String(Number(match[0]));
  const fraction = Array.from(match[2].toLowerCase()).reduce((v, ch) => v * 10 + ch.charCodeAt(0) - 96, 0) /
    Math.pow(10, match[2].length);
  return String(Number(match[1]) + fraction);
}

function cleanText(value) {
  return String(value || '').replace(/\s+/g, ' ').trim();
}

function fullSizeCover(value) {
  const url = absoluteUrl(value);
  return url.replace('/mini_images/', '/manga_images/').replace(/(\/manga_images\/[^/?#]+)\.(?:png|webp)$/i, '$1.jpg');
}

async function search({ query }) {
  const cleanQuery = String(query || '').trim();
  if (!cleanQuery) return [];
  const url = BASE_URL + '/Find/' + encodeURIComponent(cleanQuery);
  const $ = cheerio.load(await getHtml(url));
  const items = [];
  $('div.manga_search_item, div.mangaka_search_item').each(function () {
    const item = $(this);
    const link = item.find('h3 a[href], h5 a[href]').first();
    const href = absoluteUrl(link.attr('href'), url);
    const title = cleanText(link.text());
    if (!href || !title || !/\/Manga\//i.test(new URL(href).pathname)) return;
    const cover = fullSizeCover(item.find('img').first().attr('src'));
    items.push({ id: new URL(href).pathname, title, coverUrl: cover });
  });
  return items.filter((item, index, all) => all.findIndex(other => other.id === item.id) === index);
}

async function getDetails({ id, title }) {
  let mangaUrl = String(id || '').trim();
  if (/^https?:\/\//i.test(mangaUrl)) {
    const parsed = new URL(mangaUrl);
    if (!/(^|\.)mangafreak\.(net|me)$/i.test(parsed.hostname)) throw new Error('Untrusted MangaFreak host');
    mangaUrl = parsed.toString();
  } else {
    if (!/^\/?Manga\//i.test(mangaUrl)) throw new Error('Invalid MangaFreak manga path');
    mangaUrl = BASE_URL + '/' + mangaUrl.replace(/^\//, '');
  }

  const $ = cheerio.load(await getHtml(mangaUrl));
  const rows = $('div.manga_series_data > div');
  const resolvedTitle = cleanText($('div.manga_series_data h5').first().text()) || String(title || '');
  const cover = absoluteUrl($('div.manga_series_image img').first().attr('src'), mangaUrl)
    .replace('/mini_images/', '/manga_images/');
  const rawStatus = cleanText(rows.eq(2).text());
  const statusKey = rawStatus.toLowerCase();
  const status = statusKey === 'on-going' || statusKey === 'ongoing' ? 'ONGOING' :
    statusKey === 'completed' ? 'COMPLETED' : rawStatus;
  const chapters = [];
  $('div.manga_series_list tr:has(a)').each(function () {
    const row = $(this);
    const link = row.find('a[href]').first();
    const chapterUrl = absoluteUrl(link.attr('href'), mangaUrl);
    const chapterTitle = cleanText(row.find('td').first().text()) || cleanText(link.text());
    if (!chapterUrl || !chapterTitle) return;
    chapters.push({
      id: chapterUrl,
      title: chapterTitle,
      number: parseChapterNumber(chapterTitle),
      releaseDate: parseDate(row.find('td').eq(1).text())
    });
  });
  const genres = [];
  $('div.series_sub_genre_list a').each(function () {
    const value = cleanText($(this).text());
    if (value) genres.push(value);
  });
  return {
    id: String(id || ''), title: resolvedTitle,
    description: cleanText($('div.manga_series_description p').text()),
    coverUrl: cover, mediaType: 'manga', sourceId: 'mangafreak',
    status: status || '', author: cleanText(rows.eq(3).text()), genres,
    chapters
  };
}

async function getChapterPages({ chapterId }) {
  const url = absoluteUrl(String(chapterId || ''));
  if (!url || !/(^|\.)mangafreak\.(net|me)$/i.test(new URL(url).hostname)) {
    throw new Error('Invalid MangaFreak chapter URL');
  }
  const $ = cheerio.load(await getHtml(url));
  const pages = [];
  $('img#gohere[src]').each(function () {
    const src = absoluteUrl($(this).attr('src'), url);
    if (src) pages.push(src);
  });
  return pages.filter((value, index, all) => all.indexOf(value) === index);
}

module.exports = { search, getDetails, getChapterPages };
