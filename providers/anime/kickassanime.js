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
var PROVIDER_ID='kickassanime';
var PROVIDER_NAME='KickAssAnime';
var DEFAULT_BASE='https://kaa.lt';
var KAA_LANG_SUB='ja-JP';
var KAA_LANG_DUB='en-US';
function kaaBases(ctx){return rawProviderBases(ctx,PROVIDER_ID,DEFAULT_BASE,'kickassanimeBaseUrl');}
function kaaLanguage(ctx){return rawIsDub(ctx)?KAA_LANG_DUB:KAA_LANG_SUB;}
function kaaRequestedModes(ctx){var v=String(ctx.translationMode||ctx.audioPreference||ctx.preferredAudio||'sub').toLowerCase();return (v==='both'||v==='all'||v==='sub+dub'||v==='sub-dub')?['sub','dub']:[rawIsDub(ctx)?'dub':'sub'];}
function kaaToAnime(hit,base){var slug=String(hit.slug||'');return {id:slug,title:String(hit.title_en||hit.title||slug),matchTitles:[hit.title_en,hit.title,slug].filter(Boolean),coverUrl:hit.poster&&hit.poster.hq?rawAbsolute(base,hit.poster.hq):null,year:hit.year,raw:hit,base:base};}
async function kaaSearch(query,ctx){
  return rawWithMirrors(kaaBases(ctx),async function(base){
    var body=JSON.stringify({query:String(query).trim()}),data=await rawRequestJson(base+'/api/fsearch',{method:'POST',headers:{'User-Agent':RAW_UA,'Accept':'application/json, */*','Content-Type':'application/json','Referer':base+'/'},body:body});
    var results=data&&data.result||[];if(!Array.isArray(results))return [];
    var modes=kaaRequestedModes(ctx),wanted=modes.map(function(mode){return mode==='dub'?KAA_LANG_DUB:KAA_LANG_SUB;});
    return results.filter(function(hit){var locales=Array.isArray(hit.locales)?hit.locales:[];return hit.slug&&(wanted.some(function(lang){return locales.includes(lang);})||(wanted.includes(KAA_LANG_SUB)&&locales.length===0));}).map(function(hit){return kaaToAnime(hit,base);});
  });
}
async function kaaSelect(ctx){return rawSelectAnime(ctx,PROVIDER_ID,PROVIDER_NAME,function(q){return kaaSearch(q,ctx);},async function(id,row){
  if(row&&row.base)return row;
  var base=kaaBases(ctx)[0];return {id:id,title:'',matchTitles:[],raw:{slug:id},base:base};
});}
function kaaSegment(s){var v=String(s||'');if(!/^[A-Za-z0-9._-]+$/.test(v))throw new Error('Bad KickAssAnime ID');return v;}
function kaaNumber(d){var n=Number(d);return Number.isInteger(n)?String(n):String(n);}
async function kaaEpisodePage(showSlug,page,lang,ctx,base){
  var url=base+'/api/show/'+encodeURIComponent(kaaSegment(showSlug))+'/episodes?page='+encodeURIComponent(page)+'&lang='+encodeURIComponent(lang);
  return rawRequestJson(url,{headers:{'User-Agent':RAW_UA,'Accept':'application/json, */*','Referer':base+'/'} });
}
async function kaaEpisodesForLanguage(anime,lang,ctx,base){
  var first=await kaaEpisodePage(anime.id,1,lang,ctx,base);
  var pages=Array.isArray(first.pages)?Math.max(1,first.pages.length):1,all=Array.isArray(first.result)?first.result.slice():[];
  for(var page=2;page<=pages;page++){var next=await kaaEpisodePage(anime.id,page,lang,ctx,base);if(Array.isArray(next.result))all=all.concat(next.result);}
  var seen={};return all.filter(function(e){var slug=String(e.slug||'');if(!slug||seen[slug])return false;seen[slug]=1;return true;})
    .sort(function(a,b){return Number(a.episode_number)-Number(b.episode_number);})
    .map(function(e){var n=e.episode_string||kaaNumber(e.episode_number);return {id:'ep-'+n+'-'+e.slug,number:String(n),title:e.title||'',translationMode:lang===KAA_LANG_DUB?'dub':'sub'};});
}
async function kaaEpisodes(anime,ctx){
  var base=anime.base||kaaBases(ctx)[0],modes=kaaRequestedModes(ctx),out=[],seen={};
  for(var i=0;i<modes.length;i++){
    var lang=modes[i]==='dub'?KAA_LANG_DUB:KAA_LANG_SUB;
    try{
      var episodes=await kaaEpisodesForLanguage(anime,lang,ctx,base);
      episodes.forEach(function(ep){var key=ep.translationMode+'|'+ep.id;if(!seen[key]){seen[key]=1;out.push(ep);}});
    }catch(error){console.warn('[KickAssAnime] '+modes[i]+' episode list unavailable: '+(error&&error.message||error));}
  }
  return out.sort(function(a,b){return (Number(a.number)-Number(b.number))||a.translationMode.localeCompare(b.translationMode);});
}
function kaaSubtitleTracks(page){
  var regex=/"language":\[0,"([^"]*)"\],"name":\[0,"([^"]*)"\],"src":\[0,"([^"]+)"\]/g,out=[],m;
  while((m=regex.exec(page))!==null){var u=m[3].replace(/\\\//g,'/');if(rawIsHttps(u))out.push({url:u,lang:m[1],label:m[2],format:'vtt'});}
  out.sort(function(a,b){return Number(b.lang==='en')-Number(a.lang==='en');});
  var index=out.findIndex(function(t){return t.lang==='en';});
  return out.map(function(t,i){return {url:t.url,lang:t.lang||t.label,format:'vtt',label:t.label,default:i===index};});
}
function kaaAudioRendition(master,masterUrl,languages){
  var lines=String(master||'').split(/\r?\n/);
  for(var i=0;i<lines.length;i++){
    var line=lines[i].trim();if(line.indexOf('#EXT-X-MEDIA:')!==0||line.indexOf('TYPE=AUDIO')<0)continue;
    var lang=/LANGUAGE="([^"]*)"/i.exec(line),uri=/URI="([^"]*)"/i.exec(line);
    if(lang&&uri&&languages.includes(lang[1].toLowerCase())&&uri[1])return rawAbsolute(masterUrl,uri[1]);
  }
  return null;
}
async function kaaStreams(anime,ep,ctx){
  var base=anime.base||kaaBases(ctx)[0],show=kaaSegment(anime.id),epId=kaaSegment(ep.id);
  var episode=await rawRequestJson(base+'/api/show/'+show+'/episode/'+epId,{headers:{'User-Agent':RAW_UA,'Accept':'application/json, */*','Referer':base+'/'} });
  var lang=ep.translationMode==='dub'?KAA_LANG_DUB:KAA_LANG_SUB;
  if(lang===KAA_LANG_DUB&&episode.language&&episode.language!==KAA_LANG_DUB)return [];
  var servers=Array.isArray(episode.servers)?episode.servers:[],server=servers.find(function(s){return String(s.src||'').indexOf('/cat-player/player')>=0&&String(s.src||'').indexOf('type=dash')<0;});
  if(!server||!server.src)return [];
  var playerUrl=new URL(server.src),origin=playerUrl.origin,headers={'Origin':origin,'Referer':origin+'/','User-Agent':RAW_UA};
  var page=(await rawRequestText(server.src,{headers:headers})).replace(/&quot;/g,'"'),match=/"manifest":\[0,"([^"]+)"\]/.exec(page);
  var manifest=match&&match[1]?match[1].replace(/\\\//g,'/'):' ';manifest=String(manifest).trim();if(!rawIsHttps(manifest))return [];
  var master=await rawRequestText(manifest,{headers:headers}),parsed=rawParseHlsMaster(master,manifest);if(!parsed.variants.length)return [];
  if(lang===KAA_LANG_DUB){if(!kaaAudioRendition(master,manifest,['eng','en']))return [];}
  else { kaaAudioRendition(master,manifest,['jpn','ja']); }
  return [{url:manifest,type:'m3u8',quality:'Auto',headers:headers,subtitles:kaaSubtitleTracks(page),name:PROVIDER_NAME+' '+(lang===KAA_LANG_DUB?'Dub':'Sub'),language:lang===KAA_LANG_DUB?'en':'ja'}];
}
async function getStreams(anilistId,mediaType,season,episode,extraArgs){
  try{
    var ctx=rawEnsureAnimeRequest(rawContext(extraArgs),anilistId,episode);if(mediaType!=='anime'||!/^[0-9]+$/.test(String(ctx.anilistId||anilistId||'')))return [];
    var epNumber=rawEpisodeNumber(ctx);if(!epNumber)return [];
    var anime=await kaaSelect(ctx);if(!anime)return [];
    var episodes=await kaaEpisodes(anime,ctx),matches=episodes.filter(function(e){return rawSameEpisode(e.number,epNumber);});if(!matches.length)return [];
    var sources=[];
    // Query both locale-specific episode lists once, then resolve only this exact episode.
    // Missing DUB for one episode does not affect SUB or later episode ordinals.
    for(var i=0;i<matches.length;i++){
      try{sources=sources.concat(await kaaStreams(anime,matches[i],ctx));}
      catch(modeError){console.warn('[KickAssAnime] '+matches[i].translationMode+' lane unavailable: '+(modeError&&modeError.message||modeError));}
    }
    return rawMakeCandidates(ctx,sources,PROVIDER_NAME,epNumber,anime.title+' - Episode '+epNumber);
  }catch(e){console.warn('[KickAssAnime] '+(e&&e.message||e));return [];}
}
module.exports.getStreams=getStreams;
