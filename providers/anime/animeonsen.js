'use strict';

const API = 'https://api.animeonsen.xyz';
const SITE_ORIGIN = 'https://www.animeonsen.xyz';
const SITE_REFERER = SITE_ORIGIN + '/';
const USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36';

function normalizeTitle(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/\(\d{4}\)/g, ' ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function titleMatchScore(targets, englishTitle, nativeTitle) {
  const candidates = [englishTitle, nativeTitle].filter(Boolean).map(normalizeTitle).filter(Boolean);
  if (!candidates.length) return 0;
  return targets.reduce((best, target) => {
    const normalizedTarget = normalizeTitle(target);
    if (!normalizedTarget) return best;
    const score = candidates.reduce((candidateBest, candidate) => {
      if (normalizedTarget === candidate) return Math.max(candidateBest, 1);
      if (normalizedTarget.length >= 5 && candidate.length >= 5 &&
          (normalizedTarget.includes(candidate) || candidate.includes(normalizedTarget))) {
        return Math.max(candidateBest, 0.84);
      }
      const a = normalizedTarget.split(' ').filter(token => token.length > 1);
      const b = candidate.split(' ').filter(token => token.length > 1);
      if (!a.length || !b.length) return candidateBest;
      const bSet = new Set(b);
      const common = a.filter(token => bSet.has(token)).length;
      return Math.max(candidateBest, common / Math.max(new Set(a).size, bSet.size));
    }, 0);
    return Math.max(best, score);
  }, 0);
}

function titleAliases(ctx) {
  const candidates = [];
  for (const value of [ctx.title, ctx.originalTitle, ...(Array.isArray(ctx.titles) ? ctx.titles : []),
    ...(Array.isArray(ctx.aliases) ? ctx.aliases : []), ...(Array.isArray(ctx.synonyms) ? ctx.synonyms : [])]) {
    const clean = String(value || '').trim();
    if (clean && !candidates.includes(clean)) candidates.push(clean);
    if (candidates.length >= 12) break;
  }
  return candidates;
}

function episodeNumber(ctx) {
  for (const value of [ctx.episode, ctx.episodeNumber, ctx.absoluteEpisode, ctx.seasonEpisode]) {
    const number = Number(value);
    if (Number.isInteger(number) && number > 0) return number;
  }
  return 0;
}

async function apiJson(path, bearer, accept) {
  if (!bearer || !/^Bearer\s+\S+/i.test(bearer)) throw new Error('AnimeOnsen bearer token was not provided by RAW host');
  const response = await fetch(API + path, {
    method: 'GET',
    headers: {
      'Authorization': bearer,
      'Accept': accept || 'application/json',
      'User-Agent': USER_AGENT,
      'Origin': SITE_ORIGIN,
      'Referer': SITE_REFERER
    }
  });
  if (!response.ok) throw new Error('AnimeOnsen HTTP ' + response.status);
  return await response.json();
}

function absoluteHttps(value) {
  const raw = String(value || '').trim();
  if (!raw) return '';
  try {
    const result = new URL(raw, API + '/').href;
    return /^https:\/\//i.test(result) ? result : '';
  } catch (_) {
    return '';
  }
}

async function findContent(ctx, bearer) {
  const aliases = titleAliases(ctx);
  if (!aliases.length) return null;
  const results = Object.create(null);
  for (const title of aliases) {
    const query = title.replace(/-/g, '').trim();
    if (!query) continue;
    try {
      const response = await apiJson('/v4/search/' + encodeURIComponent(query), bearer);
      for (const item of Array.isArray(response.result) ? response.result : []) {
        if (item && item.content_id) results[String(item.content_id)] = item;
      }
    } catch (error) {
      console.warn('[AnimeOnsen] alias search failed: ' + (error && error.message || error));
    }
  }
  const ranked = Object.keys(results).map(id => {
    const item = results[id];
    return { item, score: titleMatchScore(aliases, item.content_title_en, item.content_title) };
  }).sort((a, b) => b.score - a.score);
  const best = ranked[0];
  if (!best || best.score < 0.92) return null;
  if (ranked[1] && best.score - ranked[1].score < 0.05) return null;
  return best.item;
}

async function getStreams(anilistId, mediaType, season, requestedEpisode, extraArgs) {
  try {
    const ctx = Object.assign({}, globalThis.__CALL_ARGS__ || {}, extraArgs || {});
    const canonicalId = String(ctx.anilistId || anilistId || '').trim();
    const episode = episodeNumber(ctx) || Number(requestedEpisode);
    if (String(mediaType || ctx.mediaType) !== 'anime' || !/^\d+$/.test(canonicalId) ||
        !Number.isInteger(episode) || episode <= 0) return [];

    const bearer = String(ctx.animeOnsenBearerToken || '');
    const content = await findContent(ctx, bearer);
    if (!content || !content.content_id) return [];

    const episodes = await apiJson('/v4/content/' + encodeURIComponent(String(content.content_id)) + '/episodes', bearer);
    const selectedEpisode = episodes && episodes[String(episode)];
    if (!selectedEpisode) return [];

    const video = await apiJson(
      '/v4/content/' + encodeURIComponent(String(content.content_id)) + '/video/' + episode,
      bearer
    );
    const uri = video && video.uri || {};
    const streamUrl = absoluteHttps(uri.stream);
    if (!streamUrl) return [];

    const cleanPath = streamUrl.split('?')[0].split('#')[0].toLowerCase();
    const type = cleanPath.endsWith('.m3u8') ? 'm3u8' : cleanPath.endsWith('.mpd') ? 'mpd' : '';
    if (!type) return [];

    const streamHeaders = {
      'User-Agent': USER_AGENT,
      'Origin': SITE_ORIGIN,
      'Referer': SITE_REFERER
    };
    const subtitleUrls = uri.subtitles && typeof uri.subtitles === 'object' ? uri.subtitles : {};
    const subtitleNames = video && video.metadata && video.metadata.subtitles &&
      typeof video.metadata.subtitles === 'object' ? video.metadata.subtitles : {};
    const subtitles = [];
    for (const languageKey of Object.keys(subtitleUrls)) {
      const label = String(subtitleNames[languageKey] || '').trim();
      const subtitleUrl = absoluteHttps(subtitleUrls[languageKey]);
      if (!label || !subtitleUrl) continue;
      const path = subtitleUrl.split('?')[0].toLowerCase();
      subtitles.push({
        url: subtitleUrl,
        lang: languageKey,
        label,
        format: path.endsWith('.ass') ? 'ass' : path.endsWith('.srt') ? 'srt' : 'vtt',
        headers: streamHeaders
      });
    }

    return [{
      name: 'AnimeOnsen',
      title: String(content.content_title_en || content.content_title || 'AnimeOnsen') +
        ' - Episode ' + episode,
      url: streamUrl,
      type,
      quality: 'Auto',
      provider: 'animeonsen',
      headers: streamHeaders,
      subtitles,
      anilistId: canonicalId,
      mediaType: 'anime',
      season: Number(season) > 0 ? Number(season) : 1,
      episode,
      episodeNumber: episode
    }];
  } catch (error) {
    console.warn('[AnimeOnsen] ' + (error && error.message || error));
    return [];
  }
}

module.exports = { getStreams };
