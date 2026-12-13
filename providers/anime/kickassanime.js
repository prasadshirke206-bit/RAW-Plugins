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
    candidate.externalAudio=Array.isArray(s.externalAudio)?s.externalAudio.filter(function(track){
      return track&&rawIsHttps(track.url)&&typeof track.language==='string'&&track.language.trim();
    }).map(function(track){return {
      url:track.url,language:track.language,title:String(track.title||track.label||track.language),
      headers:track.headers&&typeof track.headers==='object'?track.headers:{},
      isDefault:!!track.isDefault,autoSelect:track.autoSelect!==false
    };}):[];
    candidate.availableAudioLanguages=Array.isArray(s.availableAudioLanguages)?s.availableAudioLanguages.slice():[];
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
function kaaRequestedModes(ctx){
  var v=String(ctx.translationMode||ctx.audioPreference||ctx.preferredAudio||'sub').toLowerCase();
  if(v!=='sub'&&v!=='dub')return [];
  return [v];
}
function kaaPosterUrl(hit,base){
  var value=hit&&hit.poster&&(hit.poster.hq||hit.poster.sm);
  if(!value)return null;
  var raw=String(value).trim();
  if(raw.indexOf('https://')===0||raw.indexOf('http://')===0)return raw;
  if(raw.charAt(0)==='/')return rawAbsolute(base,raw);
  raw=raw.split('/').filter(Boolean).pop()||raw;
  var lower=raw.toLowerCase();
  ['.webp','.jpeg','.jpg'].forEach(function(suffix){
    if(lower.endsWith(suffix)){raw=raw.slice(0,-suffix.length);lower=raw.toLowerCase();}
  });
  return rawAbsolute(base,'/image/poster/'+encodeURIComponent(raw)+'.webp');
}
function kaaToAnime(hit,base){var slug=String(hit.slug||'');return {id:slug,title:String(hit.title_en||hit.title||slug),matchTitles:[hit.title_en,hit.title,slug].filter(Boolean),coverUrl:kaaPosterUrl(hit,base),year:hit.year,raw:hit,base:base};}
async function kaaSearch(query,ctx){
  return rawWithMirrors(kaaBases(ctx),async function(base){
    var body=JSON.stringify({query:String(query).trim()}),data=await rawRequestJson(base+'/api/fsearch',{method:'POST',headers:{'User-Agent':RAW_UA,'Accept':'application/json, */*','Content-Type':'application/json','Referer':base+'/'},body:body});
    var results=data&&data.result||[];if(!Array.isArray(results))return [];
    var catalogueLookup=String(ctx.catalogueMode||'').toLowerCase()==='episodes';
    var modes=kaaRequestedModes(ctx),wanted=modes.map(function(mode){return mode==='dub'?KAA_LANG_DUB:KAA_LANG_SUB;});
    return results.filter(function(hit){
      if(!hit.slug)return false;
      if(catalogueLookup)return true;
      var locales=Array.isArray(hit.locales)?hit.locales:[];
      return wanted.some(function(lang){return locales.includes(lang);})||(wanted.includes(KAA_LANG_SUB)&&locales.length===0);
    }).map(function(hit){return kaaToAnime(hit,base);});
  });
}
async function kaaSelect(ctx){
  // Playback receives the exact show slug from the lane catalogue. Bind it to
  // the provider mapping explicitly so rawSelectAnime bypasses every title search.
  var providerMediaId=String(ctx.providerMediaId||'').trim();
  if(providerMediaId){
    ctx.providerMappings=Object.assign({},ctx.providerMappings||{});
    ctx.providerMappings[PROVIDER_ID]=providerMediaId;
  }
  return rawSelectAnime(ctx,PROVIDER_ID,PROVIDER_NAME,function(q){return kaaSearch(q,ctx);},async function(id,row){
    if(row&&row.base)return row;
    var base=kaaBases(ctx)[0];return {id:id,title:'',matchTitles:[],raw:{slug:id},base:base};
  });
}
function kaaSegment(s){var v=String(s||'');if(!/^[A-Za-z0-9._-]+$/.test(v))throw new Error('Bad KickAssAnime ID');return v;}
function kaaNumber(d){var n=Number(d);return Number.isInteger(n)?String(n):String(n);}
async function kaaEpisodePage(showSlug,page,lang,ctx,base){
  var url=base+'/api/show/'+encodeURIComponent(kaaSegment(showSlug))+'/episodes?page='+encodeURIComponent(page)+'&lang='+encodeURIComponent(lang);
  return rawRequestJson(url,{headers:{'User-Agent':RAW_UA,'Accept':'application/json, */*','Referer':base+'/'} });
}
async function kaaEpisodesForLanguage(anime,lang,ctx,base){
  var first=await kaaEpisodePage(anime.id,1,lang,ctx,base);
  var pages=Array.isArray(first.pages)?Math.max(1,first.pages.length):1;
  var all=Array.isArray(first.result)?first.result.slice():[];
  // The API returns a small fixed page count. Fetch remaining pages with a
  // bounded worker pool instead of serial round-trips on long-running anime.
  var cursor=2;
  async function worker(){
    while(cursor<=pages){
      var page=cursor++;
      var next=await kaaEpisodePage(anime.id,page,lang,ctx,base);
      if(Array.isArray(next.result))all.push.apply(all,next.result);
    }
  }
  var workers=[];
  for(var i=0;i<Math.min(3,Math.max(0,pages-1));i++)workers.push(worker());
  await Promise.all(workers);
  var seen={};return all.filter(function(e){var slug=String(e.slug||'');if(!slug||seen[slug])return false;seen[slug]=1;return true;})
    .sort(function(a,b){return Number(a.episode_number)-Number(b.episode_number);})
    .map(function(e){var n=e.episode_string||kaaNumber(e.episode_number);return {id:'ep-'+n+'-'+e.slug,number:String(n),title:e.title||'',translationMode:lang===KAA_LANG_DUB?'dub':'sub'};});
}
async function kaaEpisodes(anime,ctx){
  var base=anime.base||kaaBases(ctx)[0],modes=kaaRequestedModes(ctx);
  if(modes.length!==1)return [];
  var mode=modes[0],lang=mode==='dub'?KAA_LANG_DUB:KAA_LANG_SUB;
  try{
    // Fetch only this lane's episode catalogue. The other mode runs in a separate call.
    return await kaaEpisodesForLanguage(anime,lang,ctx,base);
  }catch(error){
    console.warn('[KickAssAnime] '+mode+' episode list unavailable: '+(error&&error.message||error));
    return [];
  }
}
function kaaSubtitleTracks(page){
  var regex=/"language":\[0,"([^"]*)"\],"name":\[0,"([^"]*)"\],"src":\[0,"([^"]+)"\]/g,out=[],m;
  while((m=regex.exec(page))!==null){var u=m[3].replace(/\\\//g,'/');if(rawIsHttps(u))out.push({url:u,lang:m[1],label:m[2],format:'vtt'});}
  out.sort(function(a,b){return Number(b.lang==='en')-Number(a.lang==='en');});
  var index=out.findIndex(function(t){return t.lang==='en';});
  return out.map(function(t,i){return {url:t.url,lang:t.lang||t.label,format:'vtt',label:t.label,default:i===index};});
}
function kaaNormalizeAudioLanguage(value){
  var raw=String(value||'').trim().toLowerCase().replace(/_/g,'-');
  var base=raw.split('-')[0];
  if(base==='en'||base==='eng'||base==='english')return 'en';
  if(base==='ja'||base==='jpn'||base==='japanese')return 'ja';
  return '';
}
function kaaAudioRendition(master,masterUrl,languages){
  var wanted=languages.map(kaaNormalizeAudioLanguage).filter(Boolean);
  var lines=String(master||'').split(/\r?\n/);
  for(var i=0;i<lines.length;i++){
    var line=lines[i].trim();if(line.indexOf('#EXT-X-MEDIA:')!==0||!/\\bTYPE=AUDIO\\b/i.test(line))continue;
    var lang=/LANGUAGE="([^"]*)"/i.exec(line),uri=/URI="([^"]*)"/i.exec(line);
    if(lang&&uri&&wanted.includes(kaaNormalizeAudioLanguage(lang[1]))&&uri[1])return rawAbsolute(masterUrl,uri[1]);
  }
  return null;
}
var KAA_PLAYER_UA='Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0.0.0 Mobile Safari/537.36';
function kaaFixUrl(value,base){
  var raw=String(value||'').trim().replace(/\\\//g,'/');
  if(!raw)return '';
  try{return new URL(raw,base).href;}catch(_){return /^https:\/\//i.test(raw)?raw:'';}
}
function kaaHexBytes(value){
  var hex=String(value||'').trim();
  if(hex.length%2||!/^[0-9a-f]*$/i.test(hex))throw new Error('Invalid KAA hex payload');
  var bytes=new Uint8Array(hex.length/2);
  for(var i=0;i<bytes.length;i++)bytes[i]=parseInt(hex.slice(i*2,i*2+2),16);
  return bytes;
}
function kaaBytesHex(bytes){
  var out='';
  for(var i=0;i<bytes.length;i++)out+=('0'+bytes[i].toString(16)).slice(-2);
  return out;
}
async function kaaSha1(value){
  var digest=await crypto.subtle.digest('SHA-1',new TextEncoder().encode(String(value)));
  return kaaBytesHex(new Uint8Array(digest));
}
async function kaaDecryptAesCbc(cipherHex,keyHex,ivHex){
  var key=await crypto.subtle.importKey('raw',kaaHexBytes(keyHex),{name:'AES-CBC'},false,['decrypt']);
  var clear=await crypto.subtle.decrypt({name:'AES-CBC',iv:kaaHexBytes(ivHex)},key,kaaHexBytes(cipherHex));
  return new TextDecoder().decode(new Uint8Array(clear));
}
function kaaSubtitleTracksFromPage(page,playerUrl){
  // The player serializes subtitle fields as indexed arrays. Array indexes and
  // optional fields can vary, so do not require index 0 or adjacent properties.
  var regex=/"language":\[\d+,"([^"]*)"\][^}]*?"name":\[\d+,"([^"]*)"\][^}]*?"src":\[\d+,"([^"]+)"\]/g;
  var out=[],match;
  while((match=regex.exec(String(page||'')))!==null){
    var url=kaaFixUrl(match[3],playerUrl);
    if(rawIsHttps(url))out.push({url:url,lang:match[1]||match[2]||'und',label:match[2]||match[1]||'Subtitle',format:/\.srt(?:[?#]|$)/i.test(url)?'srt':'vtt'});
  }
  return out.filter(function(item,index,all){return all.findIndex(function(other){return other.url===item.url;})===index;});
}
function kaaOldServerConfig(name){
  var server=String(name||'').trim().toLowerCase();
  if(server==='vidstreaming')return {parameter:'id',key:'e13d38099bf562e8b9851a652d2043d3',order:['IP','USERAGENT','ROUTE','MID','TIMESTAMP','KEY'],timed:true};
  if(server==='duckstream')return {parameter:'mid',key:'4504447b74641ad972980a6b8ffd7631',order:['IP','USERAGENT','ROUTE','MID','TIMESTAMP','KEY'],timed:true};
  if(server==='birdstream')return {parameter:'id',key:'4b14d0ff625163e3c9a7c47926484bf2',order:['IP','USERAGENT','ROUTE','MID','KEY'],timed:false};
  return null;
}
async function kaaResolveServer(server,lang,base){
  var sourceUrl=kaaFixUrl(server&&server.src,base);
  if(!sourceUrl)return [];
  var finalUrl=sourceUrl;
  try{
    var initial=new URL(sourceUrl);
    if(initial.pathname.toLowerCase().includes('/vast')){initial.pathname='/cat-player/player';finalUrl=initial.href;}
  }catch(_){}
  var playerHost;
  try{playerHost=new URL(finalUrl).host;}catch(_){return [];}
  var requestHeaders={
    'Accept':'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    'Referer':base+'/','Origin':base,'User-Agent':KAA_PLAYER_UA
  };
  var html;
  try{html=await rawRequestText(finalUrl,{headers:requestHeaders});}
  catch(error){console.warn('[KickAssAnime] server page failed '+String(server.name||'')+': '+(error&&error.message||error));return [];}
  var clean=String(html||'').replace(/&quot;/g,'"');
  var manifestMatch=/"manifest":\[0,"([^"]+)"\]/.exec(clean);
  if(manifestMatch){
    var manifest=kaaFixUrl(manifestMatch[1],finalUrl);
    if(!rawIsHttps(manifest))return [];
    var manifestType=/\.m3u8(?:[?#]|$)/i.test(manifest)?'m3u8':'mpd';
    var headers={'Referer':finalUrl,'Origin':'https://'+playerHost,'User-Agent':KAA_PLAYER_UA};
    var availableAudioLanguages=[];
    var externalAudio=[];
    var videoSources=[];
    if(manifestType==='m3u8'){
      var master;
      try{master=await rawRequestText(manifest,{headers:headers});}
      catch(error){console.warn('[KickAssAnime] master playlist unavailable: '+(error&&error.message||error));return [];}
      var parsed=rawParseHlsMaster(master,manifest);
      if(!parsed.variants.length)return [];
      var requestedAudio=lang==='en-US'
        ?kaaAudioRendition(master,manifest,['eng','en'])
        :kaaAudioRendition(master,manifest,['jpn','ja']);
      // Mirror the native Animadroid StreamSet: when an independent audio
      // rendition exists, hand MPV direct video variants plus that exact audio
      // playlist instead of asking MPV to reinterpret the full multivariant master.
      if(lang==='en-US'&&!requestedAudio)return [];
      if(requestedAudio){
        var requestedLanguage=lang==='en-US'?'en':'ja';
        availableAudioLanguages.push(requestedLanguage);
        externalAudio.push({
          url:requestedAudio,
          language:requestedLanguage,
          title:requestedLanguage==='en'?'English':'Japanese',
          headers:headers,
          isDefault:true,
          autoSelect:true
        });
        videoSources=parsed.variants.map(function(variant){
          return {
            url:variant.url,
            quality:variant.quality?String(variant.quality)+'p':'Auto',
            type:'m3u8'
          };
        });
      } else {
        videoSources=[{url:manifest,quality:'Auto',type:'m3u8'}];
      }
    } else {
      videoSources=[{url:manifest,quality:'Auto',type:manifestType}];
    }
    var subtitles=kaaSubtitleTracksFromPage(clean,finalUrl);
    return videoSources.filter(function(source){return rawIsHttps(source.url);}).map(function(source){
      return {
        url:source.url,type:source.type,quality:source.quality,headers:headers,
        subtitles:subtitles,
        externalAudio:externalAudio,
        availableAudioLanguages:availableAudioLanguages,
        name:'KickAssAnime '+String(server.name||'Server'),
        language:lang==='en-US'?'en':'ja'
      };
    });
  }

  var config=kaaOldServerConfig(server&&server.name);
  if(!config)return [];
  var cidMarker=clean.indexOf("cid: '");
  if(cidMarker<0)return [];
  var cidStart=cidMarker+6;
  var cidEnd=clean.indexOf("'",cidStart);
  if(cidEnd<0)return [];
  var cid;
  try{cid=new TextDecoder().decode(kaaHexBytes(clean.slice(cidStart,cidEnd))).split('|');}
  catch(_){return [];}
  if(cid.length<2)return [];
  var mediaId;
  try{mediaId=new URL(finalUrl).searchParams.get(config.parameter);}
  catch(_){return [];}
  if(!mediaId)return [];
  var route=String(cid[1]).replace('player.php','source.php');
  var timestamp=String(Math.floor(Date.now()/1000)+60);
  var keyText;
  try{keyText=new TextDecoder().decode(kaaHexBytes(config.key));}catch(_){keyText='';}
  var signatureInput=config.order.map(function(part){
    if(part==='IP')return cid[0];
    if(part==='USERAGENT')return KAA_PLAYER_UA;
    if(part==='ROUTE')return route;
    if(part==='MID')return mediaId;
    if(part==='TIMESTAMP')return timestamp;
    if(part==='KEY')return keyText;
    return '';
  }).join('');
  var signature;
  try{signature=await kaaSha1(signatureInput);}
  catch(error){console.warn('[KickAssAnime] signature generation failed: '+(error&&error.message||error));return [];}
  var endpoint='https://'+playerHost+route+'?'+config.parameter+'='+encodeURIComponent(mediaId)+(config.timed?'&e='+timestamp:'')+'&s='+signature;
  var encrypted;
  try{encrypted=await rawRequestText(endpoint,{headers:{'Referer':finalUrl,'Origin':'https://'+playerHost,'Accept':'*/*','User-Agent':KAA_PLAYER_UA}});}
  catch(error){console.warn('[KickAssAnime] legacy source request failed '+String(server.name||'')+': '+(error&&error.message||error));return [];}
  var marker=String(encrypted||'').indexOf(':"');
  if(marker<0)return [];
  var payloadEnd=String(encrypted).indexOf('"',marker+2);
  if(payloadEnd<0)return [];
  var parts=String(encrypted).slice(marker+2,payloadEnd).replace(/\\/g,'').split(':');
  if(parts.length<2)return [];
  var clear;
  try{clear=await kaaDecryptAesCbc(parts[0],config.key,parts[1]);}
  catch(error){console.warn('[KickAssAnime] legacy AES decrypt failed '+String(server.name||'')+': '+(error&&error.message||error));return [];}
  var data;
  try{data=JSON.parse(clear);}catch(_){return [];}
  var hls=kaaFixUrl(data.hls,finalUrl),dash=kaaFixUrl(data.dash,finalUrl),media=hls||dash;
  if(!rawIsHttps(media))return [];
  var subtitles=Array.isArray(data.subtitles)?data.subtitles.map(function(item){
    var url=kaaFixUrl(item&&item.src,finalUrl);
    if(!rawIsHttps(url))return null;
    var language=String(item.language||item.name||'und');
    return {url:url,lang:language,label:String(item.name||language),format:/\.srt(?:[?#]|$)/i.test(url)?'srt':'vtt'};
  }).filter(Boolean):[];
  return [{
    url:media,type:hls?'m3u8':'mpd',quality:'Auto',
    headers:{'Referer':finalUrl,'Origin':'https://'+playerHost,'User-Agent':KAA_PLAYER_UA},
    subtitles:subtitles,name:'KickAssAnime '+String(server.name||'Server'),
    language:lang==='en-US'?'en':'ja'
  }];
}
async function kaaResolveServers(servers,lang,base){
  var queue=(Array.isArray(servers)?servers:[]).filter(function(server){return server&&server.src;});
  if(!queue.length)return [];
  // Match Animadroid's fast path: its first supported cat-player server is the
  // native HLS server. Do not wait for unrelated mirrors once that source works.
  var preferred=queue.filter(function(server){
    var src=String(server.src||'').toLowerCase();
    return src.indexOf('/cat-player/player')>=0&&src.indexOf('type=dash')<0;
  });
  var remaining=queue.filter(function(server){return preferred.indexOf(server)<0;});
  var ordered=preferred.concat(remaining);
  var fallbackAttempts=0;
  for(var i=0;i<ordered.length;i++){
    // Keep fallback bounded; dead mirrors must not hold a successful lane open.
    if(i>0&&fallbackAttempts>=2)break;
    if(i>0)fallbackAttempts++;
    try{
      var found=await kaaResolveServer(ordered[i],lang,base);
      if(Array.isArray(found)&&found.length){
        return found.filter(function(item,index,all){
          return all.findIndex(function(other){return other.url===item.url&&other.language===item.language;})===index;
        });
      }
    }catch(error){
      console.warn('[KickAssAnime] extractor error '+String(ordered[i].name||'')+': '+(error&&error.message||error));
    }
  }
  return [];
}
async function kaaStreams(anime,ep,ctx){
  var base=anime.base||kaaBases(ctx)[0],show=kaaSegment(anime.id),epId=kaaSegment(ep.id);
  var episode=await rawRequestJson(base+'/api/show/'+show+'/episode/'+epId,{headers:{'User-Agent':RAW_UA,'Accept':'application/json, */*','Referer':base+'/'}});
  var lang=ep.translationMode==='dub'?'en-US':'ja-JP';
  if(episode.language&&episode.language!==lang)return [];
  var servers=Array.isArray(episode.servers)?episode.servers:[];
  return await kaaResolveServers(servers,lang,base);
}
// Catalogue API used by RAW's details/search/home UI. Each lane returns its own
// exact episode IDs and count; never infer DUB coverage from a prefix/count.
// Android calls this optional entrypoint as getAnimeCatalogue(anilistId, context).
// Each lane is fetched from its own locale endpoint and keeps its own provider episode IDs.
async function getAnimeCatalogue(anilistId, args) {
  try {
    var ctx=rawEnsureAnimeRequest(rawContext(args),anilistId,1);
    var canonicalId=String(anilistId||ctx.anilistId||'').trim();
    if(!/^[0-9]+$/.test(canonicalId)||String(ctx.mediaType||'anime')!=='anime')return null;
    ctx.catalogueMode='episodes';

    // Catalogue identity lookup must not filter the show by SUB-only or DUB-only locale.
    var anime=await kaaSelect(ctx);
    if(!anime||!anime.id)return null;
    var base=anime.base||kaaBases(ctx)[0];

    // SUB and DUB are independent upstream catalogues. Fetch them in parallel;
    // failure of one lane must not delay or erase a successful result from the other.
    var laneResults=await Promise.all([
      kaaEpisodesForLanguage(anime,KAA_LANG_SUB,ctx,base).then(
        function(rows){return {rows:rows,known:true};},
        function(error){console.warn('[KickAssAnime] SUB catalogue unavailable: '+(error&&error.message||error));return {rows:[],known:false};}
      ),
      kaaEpisodesForLanguage(anime,KAA_LANG_DUB,ctx,base).then(
        function(rows){return {rows:rows,known:true};},
        function(error){console.warn('[KickAssAnime] DUB catalogue unavailable: '+(error&&error.message||error));return {rows:[],known:false};}
      )
    ]);
    var subRows=laneResults[0].rows,dubRows=laneResults[1].rows;
    var subKnown=laneResults[0].known,dubKnown=laneResults[1].known;
    if(!subKnown&&!dubKnown)return null;

    function catalogueRows(rows){
      return rows.map(function(item){
        return {
          number:String(item.number),
          providerEpisodeId:String(item.id),
          title:String(item.title||'')
        };
      });
    }
    return {
      providerId:PROVIDER_ID,
      anilistId:Number(canonicalId),
      animeId:String(anime.id),
      title:String(anime.title||anime.id),
      posterUrl:anime.coverUrl||null,
      subEpisodes:subKnown?subRows.length:null,
      dubEpisodes:dubKnown?dubRows.length:null,
      availabilityKnown:{sub:subKnown,dub:dubKnown},
      episodesByMode:{
        sub:subKnown?catalogueRows(subRows):[],
        dub:dubKnown?catalogueRows(dubRows):[]
      }
    };
  }catch(error){
    console.warn('[KickAssAnime] catalogue unavailable: '+(error&&error.message||error));
    return null;
  }
}

async function getStreams(anilistId,mediaType,season,episode,extraArgs){
  try{
    var ctx=rawEnsureAnimeRequest(rawContext(extraArgs),anilistId,episode);if(mediaType!=='anime'||!/^[0-9]+$/.test(String(ctx.anilistId||anilistId||'')))return [];
    var epNumber=rawEpisodeNumber(ctx);if(!epNumber)return [];
    var anime=await kaaSelect(ctx);if(!anime)return [];
    var requestedModes=kaaRequestedModes(ctx);
    if(requestedModes.length!==1)return [];
    var requestedMode=requestedModes[0];
    var attachedEpisodeId=String(ctx.providerEpisodeId||'').trim();
    var selectedEpisode=null;
    if(attachedEpisodeId){
      // A catalogue-bound lane source must be used exactly as returned. Reject
      // mismatched IDs instead of re-searching another translation/episode.
      var expectedPrefix='ep-'+String(epNumber)+'-';
      if(attachedEpisodeId.indexOf(expectedPrefix)!==0)return [];
      selectedEpisode={
        id:attachedEpisodeId,
        number:String(epNumber),
        title:'',
        translationMode:requestedMode
      };
    }else{
      var episodes=await kaaEpisodes(anime,ctx);
      var matches=episodes.filter(function(e){
        return e.translationMode===requestedMode&&rawSameEpisode(e.number,epNumber);
      });
      if(matches.length!==1)return [];
      selectedEpisode=matches[0];
    }
    var sources=[];
    try{sources=await kaaStreams(anime,selectedEpisode,ctx);}
    catch(modeError){console.warn('[KickAssAnime] '+requestedMode+' lane unavailable: '+(modeError&&modeError.message||modeError));}
    return rawMakeCandidates(ctx,sources,PROVIDER_NAME,epNumber,anime.title+' - Episode '+epNumber);
  }catch(e){console.warn('[KickAssAnime] '+(e&&e.message||e));return [];}
}
module.exports.getStreams=getStreams;
module.exports.getAnimeCatalogue=getAnimeCatalogue;
module.exports.__test={kaaAudioRendition:kaaAudioRendition,kaaNormalizeAudioLanguage:kaaNormalizeAudioLanguage,kaaRequestedModes:kaaRequestedModes,kaaSubtitleTracksFromPage:kaaSubtitleTracksFromPage,kaaParseHlsMaster:rawParseHlsMaster};
