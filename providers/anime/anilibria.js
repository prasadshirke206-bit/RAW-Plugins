/*
 * Animadroid provider-port compatibility layer.
 * Derived from borovas-dev/animadroid (GPL-3.0), commit
 * f741f97f714a30cd3f02a871f7ad7cc544a199ea. Adapted for RAW's QuickJS API v1.
 * See providers/anime/NOTICE.md and providers/anime/LICENSE.
 */
var cheerio = require('cheerio');
var RAW_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
var RAW_ALLOWED_QUALITIES = { '2160p':1, '1440p':1, '1080p':1, '720p':1, '480p':1, '360p':1, '240p':1, '144p':1, 'Auto':1 };
function rawContext(extra) {
  var base = (typeof globalThis !== 'undefined' && globalThis.__CALL_ARGS__) || {};
  var out = {};
  Object.keys(base).forEach(function(k) { out[k] = base[k]; });
  if (extra && typeof extra === 'object') Object.keys(extra).forEach(function(k) { out[k] = extra[k]; });
  return out;
}
function rawNormTitle(value) {
  return String(value || '').toLowerCase().replace(/&amp;/g, 'and').replace(/&/g, ' and ')
    .replace(/[^\p{L}\p{N}]+/gu, '').trim();
}
function rawCollectAliases(ctx) {
  var out = [], seen = {};
  function add(value) {
    if (typeof value === 'string') {
      var s = value.trim(), k = rawNormTitle(s);
      if (k && !seen[k]) { seen[k] = true; out.push(s); }
    } else if (Array.isArray(value)) value.forEach(add);
    else if (value && typeof value === 'object') {
      ['english','romaji','native','title','name','value','main'].forEach(function(k) { if (Object.prototype.hasOwnProperty.call(value,k)) add(value[k]); });
      Object.keys(value).forEach(function(k) { if (!['english','romaji','native','title','name','value','main'].includes(k)) add(value[k]); });
    }
  }
  add(ctx.title); add(ctx.name); add(ctx.originalTitle); add(ctx.englishTitle); add(ctx.romajiTitle); add(ctx.nativeTitle);
  add(ctx.titles); add(ctx.aliases); add(ctx.synonyms); add(ctx.titleAliases); add(ctx.alternativeTitles);
  return out.slice(0, 32);
}
function rawMappedId(ctx, providerId, providerName) {
  var maps = ctx.providerMappings || {};
  var value = maps[providerId] || maps[providerName] ||
    (ctx.providerIds && ctx.providerIds[providerId]) || ctx[providerId + 'Slug'] || ctx[providerId + 'Id'];
  if (!value && ctx.provider === providerId) value = ctx.providerMediaId;
  if (value && typeof value === 'object') value = value.slug || value.id || value.url || value.value || '';
  if (typeof value !== 'string' && typeof value !== 'number') return '';
  value = String(value).trim();
  if (!value) return '';
  if (/^https?:\/\//i.test(value)) {
    try { var u = new URL(value); value = u.pathname.replace(/\/+$/,'').split('/').pop() || ''; } catch (_) {}
  }
  return value.replace(/\/+$/,'').trim();
}
function rawTitleMatches(row, aliases) {
  var names = [];
  if (row) {
    ['title','titleEn','title_en','englishTitle','english_title','name','alias','link','slug'].forEach(function(k) {
      if (typeof row[k] === 'string') names.push(row[k]);
    });
    if (Array.isArray(row.matchTitles)) names = names.concat(row.matchTitles);
    if (row.titles && typeof row.titles === 'object') names = names.concat(Object.keys(row.titles).map(function(k){return row.titles[k];}));
    if (row.alternativeTitle && typeof row.alternativeTitle === 'object') names = names.concat(Object.keys(row.alternativeTitle).map(function(k){return row.alternativeTitle[k];}));
  }
  var normNames = names.map(rawNormTitle).filter(Boolean);
  return aliases.some(function(a) { var n = rawNormTitle(a); return n && normNames.includes(n); });
}
async function rawSelectAnime(ctx, providerId, providerName, searchForAlias, fetchAnimeById) {
  var aliases = rawCollectAliases(ctx), mapped = rawMappedId(ctx, providerId, providerName);
  if (mapped) {
    var mappedAnime = await fetchAnimeById(mapped);
    if (!mappedAnime) return null;
    if (aliases.length && mappedAnime.matchTitles && mappedAnime.matchTitles.length && !rawTitleMatches(mappedAnime, aliases)) return null;
    return mappedAnime;
  }
  if (!aliases.length) return null;
  var matches = {};
  for (var i = 0; i < aliases.length; i++) {
    var rows;
    try { rows = await searchForAlias(aliases[i]); } catch (_) { continue; }
    if (!Array.isArray(rows)) continue;
    for (var j = 0; j < rows.length; j++) {
      var row = rows[j];
      var id = row && (row.id != null ? String(row.id) : row.slug != null ? String(row.slug) : '');
      if (!id || !rawTitleMatches(row, [aliases[i]])) continue;
      matches[id] = row;
    }
  }
  var ids = Object.keys(matches);
  if (ids.length !== 1) return null;
  var selected = await fetchAnimeById(ids[0], matches[ids[0]]);
  if (!selected) return null;
  var searchRow = matches[ids[0]];
  if (!rawTitleMatches(selected, aliases) && !rawTitleMatches(searchRow, aliases)) return null;
  // Retain provider-supplied episode counts, IDs and artwork from the exact search result.
  ['subEpisodes','dubEpisodes','episodeCount','coverUrl','year','base'].forEach(function(k) {
    if ((selected[k] == null || selected[k] === '') && searchRow[k] != null) selected[k] = searchRow[k];
  });
  return selected;
}
function rawEnsureAnimeRequest(ctx, anilistId, episode) {
  if (ctx.anilistId == null || String(ctx.anilistId).trim() === '') ctx.anilistId = String(anilistId == null ? '' : anilistId).trim();
  if (ctx.episodeNumber == null && episode != null) ctx.episodeNumber = Number(episode);
  return ctx;
}
function rawEpisodeNumber(ctx) {
  var n = Number(ctx.episodeNumber != null ? ctx.episodeNumber : (ctx.episode != null ? ctx.episode : ctx.seasonEpisode));
  return Number.isFinite(n) && n > 0 ? n : 0;
}
function rawSameEpisode(a, b) {
  var x = Number(a), y = Number(b);
  return Number.isFinite(x) && Number.isFinite(y) && x === y;
}
function rawAbsolute(base, ref) {
  if (!ref) return '';
  var s = String(ref).replace(/\\\//g, '/').replace(/&amp;/g, '&');
  try { return new URL(s, base).href; } catch (_) { return /^https:\/\//i.test(s) ? s : ''; }
}
function rawIsHttps(url) { return typeof url === 'string' && /^https:\/\/[^\s]+$/i.test(url); }
function rawChallenge(response, body, url) {
  var cf = response && response.headers && typeof response.headers.get === 'function' ? response.headers.get('cf-mitigated') : '';
  if ((response && (response.status === 403 || response.status === 503)) &&
      (String(cf).toLowerCase() === 'challenge' || /<title>\s*just a moment|cf-chl-|challenge-platform/i.test(String(body || '').slice(0, 65536)))) {
    var e = new Error('Cloudflare verification is required; complete it through a normal user-visible browser flow: ' + url);
    e.code = 'RAW_USER_ACTION_REQUIRED';
    throw e;
  }
}
async function rawRequestText(url, options) {
  options = options || {};
  if (!/^https:\/\//i.test(String(url))) throw new Error('Only HTTPS provider requests are allowed: ' + url);
  var headers = Object.assign({ 'User-Agent': RAW_UA, 'Accept-Language': 'en-US,en;q=0.9' }, options.headers || {});
  var response;
  try {
    response = await fetch(url, { method: options.method || 'GET', headers: headers, body: options.body, redirect: options.redirect || 'follow' });
  } catch (networkError) {
    networkError.rawRetryable = true;
    throw networkError;
  }
  var body = typeof response.body === 'string' ? response.body : await response.text();
  rawChallenge(response, body, url);
  if (!response.ok) {
    var error = new Error('HTTP ' + response.status + ' from ' + url);
    error.statusCode = Number(response.status);
    error.rawRetryable = Number(response.status) >= 500;
    throw error;
  }
  return body;
}
async function rawRequestJson(url, options) {
  var text = await rawRequestText(url, options);
  try { return JSON.parse(text); } catch (e) { throw new Error('Unexpected JSON response from ' + url + ': ' + e.message); }
}
function rawProviderBases(ctx, providerId, defaultBase, baseField) {
  var mirrors = ctx.providerMirrors && ctx.providerMirrors[providerId];
  if (typeof mirrors === 'string') mirrors = [mirrors];
  if (!Array.isArray(mirrors) || !mirrors.length) mirrors = ctx[providerId + 'BaseUrls'];
  if (typeof mirrors === 'string') mirrors = [mirrors];
  if (!Array.isArray(mirrors) || !mirrors.length) mirrors = [ctx[baseField || providerId + 'BaseUrl'] || defaultBase];
  var out = [], seen = {};
  mirrors.forEach(function(v) {
    var base = String(v || '').replace(/\/+$/,'').trim();
    if (!/^https:\/\//i.test(base) || seen[base]) return;
    seen[base] = true; out.push(base);
  });
  return out.length ? out : [String(defaultBase).replace(/\/+$/,'')];
}
function rawIsMirrorRetryable(error) {
  return !!(error && (error.rawRetryable === true || (error.code !== 'RAW_USER_ACTION_REQUIRED' && error.statusCode >= 500)));
}
async function rawWithMirrors(bases, action) {
  var list = Array.isArray(bases) && bases.length ? bases : [];
  var last = null;
  for (var i = 0; i < list.length; i++) {
    try { return await action(list[i]); }
    catch (error) { last = error; if (!rawIsMirrorRetryable(error)) throw error; }
  }
  if (last) throw last;
  throw new Error('No HTTPS provider mirror configured');
}
function rawParseHlsMaster(text, masterUrl) {
  var lines = String(text || '').split(/\r?\n/).map(function(x){return x.trim();});
  var variants = [], audio = null;
  for (var i=0;i<lines.length;i++) {
    var line=lines[i];
    if (line.indexOf('#EXT-X-STREAM-INF')===0) {
      var hm=/RESOLUTION=\d+x(\d+)/i.exec(line), h=hm?parseInt(hm[1],10):null;
      var j=i+1; while(j<lines.length && (!lines[j] || lines[j].charAt(0)==='#')) j++;
      if(j<lines.length) variants.push({quality:h,url:rawAbsolute(masterUrl,lines[j])});
      i=j;
    } else if (!audio && line.indexOf('#EXT-X-MEDIA:TYPE=AUDIO')===0 && /DEFAULT=YES/i.test(line)) {
      var am=/URI="([^"]*)"/i.exec(line); if(am) audio=rawAbsolute(masterUrl,am[1]);
    }
  }
  variants.sort(function(a,b){return (b.quality||-1)-(a.quality||-1);});
  return {variants:variants,audio:audio};
}
function rawCanonicalQuality(value) {
  var s=String(value==null?'':value).toLowerCase();
  if(s==='auto') return 'Auto';
  var m=/^(\d{3,4})p?$/.exec(s); if(!m) return 'Auto';
  var q=m[1]+'p'; return RAW_ALLOWED_QUALITIES[q]?q:'Auto';
}
function rawStreamType(url, explicit) {
  var t=String(explicit||'').toLowerCase(), u=String(url||'').toLowerCase().split(/[?#]/)[0];
  if(t==='hls'||t==='m3u8'||u.endsWith('.m3u8')) return 'm3u8';
  if(t==='mpd'||t==='dash'||u.endsWith('.mpd')) return 'mpd';
  if(t==='mkv'||u.endsWith('.mkv')) return 'mkv';
  if(t==='mp4'||u.endsWith('.mp4')||u.endsWith('.webm')||u.endsWith('.m4v')) return 'mp4';
  return '';
}
function rawNormalizeSubtitles(items) {
  var out=[], seen={};
  (Array.isArray(items)?items:[]).forEach(function(t){
    if(!t || !rawIsHttps(t.url)) return;
    var lang=String(t.lang||t.language||t.label||'und').trim();
    var fmt=String(t.format||String(t.url).split(/[?#]/)[0].split('.').pop()||'vtt').toLowerCase();
    var key=t.url+'|'+lang; if(seen[key]) return; seen[key]=1;
    out.push({url:t.url,lang:lang,format:fmt});
  });
  return out;
}
function rawMakeCandidates(ctx, sources, displayName, episode, title) {
  var anilistId=String(ctx.anilistId||'').trim(), ep=rawEpisodeNumber(ctx);
  if(!/^\d+$/.test(anilistId) || !ep || Number(episode)!==ep) return [];
  var out=[], seen={};
  (Array.isArray(sources)?sources:[]).forEach(function(s){
    if(!s || !rawIsHttps(s.url)) return;
    var type=rawStreamType(s.url,s.type); if(!type) return;
    var headers={}; if(s.headers && typeof s.headers==='object') Object.keys(s.headers).forEach(function(k){if(typeof s.headers[k]==='string') headers[k]=s.headers[k];});
    var subtitles=rawNormalizeSubtitles(s.subtitles);
    var q=rawCanonicalQuality(s.quality);
    var key=s.url+'|'+type+'|'+q+'|'+JSON.stringify(headers)+'|'+JSON.stringify(subtitles); if(seen[key]) return; seen[key]=1;
    var candidate={
      name:String(s.name||displayName),
      title:String(s.title||title||displayName+' - Episode '+episode),
      url:s.url,
      quality:q,
      type:type,
      provider:PROVIDER_ID,
      headers:headers,
      subtitles:subtitles,
      anilistId:anilistId,
      episodeNumber:ep
    };
    if (typeof s.language === 'string' && s.language.trim()) candidate.language=s.language.trim();
    out.push(candidate);
  });
  return out;
}
function rawIsDub(ctx, langHint) {
  var v=String(ctx.preferredAudio||ctx.audioPreference||ctx.translationMode||langHint||'').toLowerCase();
  return /^(dub|dublado|english|en|eng|pl|polish)$/i.test(v);
}
function rawCleanText(value) { return String(value||'').replace(/\s+/g,' ').trim(); }
function rawEncodePathSegment(value) { return encodeURIComponent(String(value)); }
async function rawSleep(ms) {
  return new Promise(function(resolve){ setTimeout(resolve, Math.max(0,Math.min(60000,ms))); });
}
var PROVIDER_ID = 'anilibria';
var PROVIDER_NAME = 'AniLibria';
var DEFAULT_BASE = 'https://anilibria.top';
var DEFAULT_API_PATH = '/api/v1';
function anilibriaBases(ctx) { return rawProviderBases(ctx, PROVIDER_ID, DEFAULT_BASE, 'anilibriaBaseUrl'); }
function anilibriaApiPath(ctx) { return '/' + String(ctx.anilibriaApiPath || DEFAULT_API_PATH).replace(/^\/+|\/+$/g,''); }
function anilibriaTitle(r) { return rawCleanText((r.name && (r.name.main || r.name.english)) || r.alias || r.id); }
function anilibriaToAnime(r, origin) {
  var poster = r.poster || {};
  var cover = poster.src || poster.preview || poster.thumbnail || '';
  if (cover && !/^https?:\/\//i.test(cover)) cover = origin + (cover.charAt(0)==='/' ? '' : '/') + cover;
  return { id:String(r.id), title:anilibriaTitle(r), matchTitles:[r.name&&r.name.main,r.name&&r.name.english,r.alias].filter(Boolean), coverUrl:cover, raw:r, base:origin };
}
async function anilibriaSearch(query, ctx) {
  return rawWithMirrors(anilibriaBases(ctx), async function(origin) {
    var url=origin+anilibriaApiPath(ctx)+'/app/search/releases?query='+encodeURIComponent(String(query).trim());
    var data=await rawRequestJson(url,{headers:{'Accept':'application/json','Accept-Language':'ru,en;q=0.8','Referer':origin+'/','User-Agent':RAW_UA}});
    if (!Array.isArray(data)) return [];
    return data.map(function(r){return anilibriaToAnime(r,origin);});
  });
}
async function anilibriaRelease(id, origin, ctx) {
  if (!/^[A-Za-z0-9_-]+$/.test(String(id))) throw new Error('Bad AniLibria release ID');
  var url=origin+anilibriaApiPath(ctx)+'/anime/releases/'+encodeURIComponent(String(id));
  return rawRequestJson(url,{headers:{'Accept':'application/json','Accept-Language':'ru,en;q=0.8','Referer':origin+'/','User-Agent':RAW_UA}});
}
async function anilibriaSelect(ctx) {
  return rawSelectAnime(ctx,PROVIDER_ID,PROVIDER_NAME,function(q){return anilibriaSearch(q,ctx);},async function(id,row){
    var base=row&&row.base?row.base:anilibriaBases(ctx)[0];
    var pair=await rawWithMirrors([base].concat(anilibriaBases(ctx).filter(function(x){return x!==base;})),async function(origin){return {base:origin,release:await anilibriaRelease(id,origin,ctx)};});
    var release=pair.release;
    return {id:String(release.id),title:anilibriaTitle(release),matchTitles:[release.name&&release.name.main,release.name&&release.name.english,release.alias].filter(Boolean),raw:release,base:pair.base};
  });
}
function anilibriaNumber(o) { var n=Number(o); return Number.isFinite(n)?String(n):''; }
async function getStreams(anilistId, mediaType, season, episode, extraArgs) {
  try {
    var ctx=rawEnsureAnimeRequest(rawContext(extraArgs),anilistId,episode);
    if (mediaType!=='anime' || !/^\d+$/.test(String(ctx.anilistId||anilistId||''))) return [];
    var epNumber=rawEpisodeNumber(ctx);
    if (!epNumber || rawIsDub(ctx)) return [];
    var selected=await anilibriaSelect(ctx);
    if (!selected || !selected.raw) return [];
    var release=selected.raw, origin=selected.base||anilibriaBases(ctx)[0];
    var episodes=Array.isArray(release.episodes)?release.episodes:[];
    var matches=episodes.filter(function(e){return rawSameEpisode(anilibriaNumber(e.ordinal),epNumber);});
    if (matches.length!==1) return [];
    var ep=matches[0];
    var rows=[[1080,ep.hls_1080],[720,ep.hls_720],[480,ep.hls_480]];
    var sources=rows.filter(function(x){return typeof x[1]==='string' && x[1].trim();}).map(function(x){
      return {url:rawAbsolute(origin,x[1]),quality:String(x[0])+'p',type:'m3u8',name:PROVIDER_NAME+' '+x[0]+'p',headers:{'Referer':origin+'/','User-Agent':RAW_UA},language:'ru'};
    });
    return rawMakeCandidates(ctx,sources,PROVIDER_NAME,epNumber,selected.title+' - Episode '+epNumber);
  } catch (e) { console.warn('[AniLibria] '+(e && e.message || e)); return []; }
}
module.exports.getStreams=getStreams;
