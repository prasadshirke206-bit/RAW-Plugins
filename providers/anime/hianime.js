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
var PROVIDER_ID='hianime';
var PROVIDER_NAME='HiAnime';
var DEFAULT_BASE='https://hianime.at';
var HIANIME_EMBED_KEY='otaku-embed-v1';
var HIANIME_SERVER_NAME='ZokoAnime';
function hianimeBases(ctx){return rawProviderBases(ctx,PROVIDER_ID,DEFAULT_BASE,'hianimeBaseUrl');}
function hianimeHtmlPayload(body){
  var t=String(body||'').trimStart();
  if(t.charAt(0)==='{'){try{var j=JSON.parse(t);if(typeof j.html==='string')return j.html;}catch(_){}}
  return String(body||'').replace(/\\/g,'');
}
function hianimeSlugNumeric(slug){var m=/(\d+)$/.exec(String(slug||''));return m?m[1]:'';}
function hianimeSearchPageRows(html,base){
  var $=cheerio.load(html),rows=[],seen={};
  var details=$('div.film-detail');
  for(var i=0;i<details.length;i++){
    var detail=details.eq(i),a=detail.find('h3.film-name a').first();
    var href=String(a.attr('href')||'').split('?')[0].replace(/\/+$/,'');
    var id=href.split('/').pop()||'',title=String(a.attr('title')||a.text()||'').trim();
    if(!id||!title||seen[id])continue; seen[id]=1;
    var poster=$('.film-poster img').eq(i),cover=poster.attr('data-src')||poster.attr('src')||'';
    if(/^data:/i.test(cover))cover='';
    function tick(sel){var x=$(sel).eq(i).text().replace(/[^0-9]/g,'');return x?Number(x):null;}
    rows.push({id:id,title:title,matchTitles:[title],coverUrl:rawAbsolute(base,cover),subEpisodes:tick('.tick-sub'),dubEpisodes:tick('.tick-dub'),base:base});
  }
  return rows;
}
async function hianimeSearch(query,ctx){
  return rawWithMirrors(hianimeBases(ctx),async function(base){
    var url=base+'/search?keyword='+encodeURIComponent(String(query).trim()).replace(/%20/g,'+');
    var page=await rawRequestText(url,{headers:{'User-Agent':RAW_UA,'Referer':base+'/','Accept-Language':'en-US,en;q=0.9'}});
    if(/<title>\s*Just a moment/i.test(page))throw new Error('HiAnime Cloudflare verification required');
    return hianimeSearchPageRows(page,base);
  });
}
async function hianimeAnimeById(id,ctx,row){
  var bases=row&&row.base?[row.base].concat(hianimeBases(ctx).filter(function(x){return x!==row.base;})):hianimeBases(ctx),last=null;
  for(var i=0;i<bases.length;i++){
    var base=bases[i];
    for(var path of ['/'+encodeURIComponent(id),'/watch/'+encodeURIComponent(id)]){
      try{
        var html=await rawRequestText(base+path,{headers:{'User-Agent':RAW_UA,'Referer':base+'/','Accept-Language':'en-US,en;q=0.9'}});
        var $=cheerio.load(html),title=String($('.film-name').first().text()||$('meta[property="og:title"]').attr('content')||row&&row.title||id).trim();
        var synopsis=String($('.film-description .text').first().text()||$('meta[property="og:description"]').attr('content')||'').trim();
        var cover=String($('.anisc-poster img').first().attr('src')||$('meta[property="og:image"]').attr('content')||row&&row.coverUrl||'');
        return {id:id,title:title,matchTitles:[title].concat(row&&row.matchTitles||[]),raw:{base:base,html:html},synopsis:synopsis,coverUrl:cover,
          subEpisodes:row&&row.subEpisodes,dubEpisodes:row&&row.dubEpisodes,base:base};
      }catch(e){last=e;}
    }
  }
  throw last||new Error('HiAnime details unavailable');
}
async function hianimeSelect(ctx){return rawSelectAnime(ctx,PROVIDER_ID,PROVIDER_NAME,function(q){return hianimeSearch(q,ctx);},function(id,row){return hianimeAnimeById(id,ctx,row);});}
async function hianimeEpisodes(anime,mode,ctx){
  var num=hianimeSlugNumeric(anime.id); if(!num)throw new Error('Unsupported HiAnime id (expected <slug>-<number>)');
  var base=anime.raw.base||anime.base,body=await rawRequestText(base+'/api/theme/episode/list/'+num,{headers:{'User-Agent':RAW_UA,'Referer':base+'/','Accept':'application/json, */*'}});
  var $=cheerio.load(hianimeHtmlPayload(body)),episodes=[];
  $('.ep-item').each(function(i,el){var n=String($(el).attr('data-number')||'').trim(),id=String($(el).attr('data-id')||'').trim(),href=String($(el).attr('href')||'');if(n&&id)episodes.push({id:id,number:n,title:String($(el).attr('title')||''),href:href});});
  var preferred=episodes.filter(function(e){return e.href.indexOf('/watch/'+anime.id+'?ep=')>=0;});
  if(!preferred.length)preferred=episodes.filter(function(e){return e.href.indexOf('/watch/')>=0&&e.href.indexOf('?ep=')>=0;});
  var seen={};episodes=preferred.filter(function(e){if(seen[e.id])return false;seen[e.id]=1;return true;}).sort(function(a,b){return (Number(a.number)||Infinity)-(Number(b.number)||Infinity);});
  // Catalogue dubEpisodes is an aggregate count, not proof that the first N episodes are dubbed.
  // Keep the complete episode list and let the exact episode's server endpoint decide availability.
  return episodes;
}
function hianimeBase64Bytes(s){var clean=String(s||'').trim().replace(/-/g,'+').replace(/_/g,'/').replace(/=+$/,'');while(clean.length%4)clean+='=';var bin=atob(clean),arr=new Uint8Array(bin.length);for(var i=0;i<bin.length;i++)arr[i]=bin.charCodeAt(i);return arr;}
function hianimeDecodeBlob(blob,key){var b=hianimeBase64Bytes(blob),k=new TextEncoder().encode(key||HIANIME_EMBED_KEY),out=new Uint8Array(b.length);for(var i=0;i<b.length;i++)out[i]=b[i]^k[i%k.length];return new TextDecoder().decode(out);}
function hianimeParseSkip(o){if(!o||typeof o!=='object')return null;var s=Number(o.start),e=Number(o.end);return Number.isFinite(s)&&Number.isFinite(e)&&e>s&&s>=0?{start:s,end:e}:null;}
function hianimeParseConfig(text){
  var o;try{o=JSON.parse(text);}catch(_){return null;}
  var master=typeof o.src==='string'&&o.src.indexOf('.m3u8')>=0?o.src:null;
  var subs=(Array.isArray(o.subtitles)?o.subtitles:[]).map(function(t){if(!t||!t.src)return null;return {url:String(t.src),lang:String(t.lang||t.label||'und'),label:String(t.label||t.lang||'Sub'),format:/\.srt(?:[?#]|$)/i.test(t.src)?'srt':'vtt',default:!!t.default};}).filter(Boolean).sort(function(a,b){return Number(b.default)-Number(a.default);});
  var sprite=typeof o.sprite_vtt==='string'&&/^https:\/\//i.test(o.sprite_vtt.trim())?o.sprite_vtt.trim():null;
  return {master:master,subtitles:subs,intro:hianimeParseSkip(o.skip&&o.skip.intro),outro:hianimeParseSkip(o.skip&&o.skip.outro),sprite:sprite};
}
function hianimeParseAudioRenditions(playlist,masterUrl){
  var lines=String(playlist||'').split(/\r?\n/),tracks=[],languages=[];
  lines.forEach(function(line){
    line=String(line||'').trim();
    if(line.indexOf('#EXT-X-MEDIA:')!==0||!/\bTYPE=AUDIO\b/i.test(line))return;
    var attrs={},regex=/([A-Z0-9-]+)=(?:"([^"]*)"|([^,]*))/g,match;
    while((match=regex.exec(line.substring(line.indexOf(':')+1)))!==null){
      attrs[match[1].toUpperCase()]=(match[2]||match[3]||'').trim();
    }
    var raw=String(attrs.LANGUAGE||attrs.NAME||'').trim().toLowerCase();
    var language=/^(en|eng|english)(-|$)/.test(raw)||raw.indexOf('english')>=0?'en':
      /^(ja|jpn|japanese)(-|$)/.test(raw)||raw.indexOf('japanese')>=0?'ja':'';
    if(!language)return;
    if(languages.indexOf(language)<0)languages.push(language);
    var url=attrs.URI?rawAbsolute(masterUrl,attrs.URI):'';
    if(url&&rawIsHttps(url)){
      tracks.push({
        url:url,language:language,
        title:String(attrs.NAME|| (language==='en'?'English':'Japanese')),
        isDefault:String(attrs.DEFAULT||'').toUpperCase()==='YES',
        autoSelect:String(attrs.AUTOSELECT||'YES').toUpperCase()!=='NO'
      });
    }
  });
  return {tracks:tracks,languages:languages};
}
async function hianimeGetEmbedUrl(base,episodeId,mode,ctx){
  var body=await rawRequestText(base+'/api/theme/episode/servers?episodeId='+encodeURIComponent(episodeId),{headers:{'User-Agent':RAW_UA,'Referer':base+'/','Accept':'application/json, */*'}});
  var $=cheerio.load(hianimeHtmlPayload(body)),type=mode==='dub'?'dub':'sub',preferred='',fallback='';
  // Prefer the configured server, but fall back only to another server of the SAME mode.
  // Never convert a SUB source into a DUB result or vice versa.
  $('.server-item[data-type="'+type+'"]').each(function(i,el){
    var hash=String($(el).attr('data-hash')||'');
    if(!hash)return;
    if(String($(el).attr('data-server-name')||'')===String(ctx.hianimeServerName||HIANIME_SERVER_NAME))preferred=hash;
    if(!fallback)fallback=hash;
  });
  var hash=preferred||fallback;
  if(!hash)return null;
  try{return new TextDecoder().decode(hianimeBase64Bytes(hash)).trim();}catch(_){return null;}
}
async function hianimeStreams(anime,episode,mode,ctx){
  var base=anime.raw.base||anime.base,embed=await hianimeGetEmbedUrl(base,episode.id,mode,ctx);if(!embed)return [];
  if(!rawIsHttps(embed))return [];
  var refr;try{refr=new URL(embed).origin+'/';}catch(_){return [];}
  var html=await rawRequestText(embed,{headers:{'User-Agent':RAW_UA,'Referer':base+'/','Accept-Language':'en-US,en;q=0.9'}});
  var m=/window\.__P\s*=\s*"([^"]*)"/.exec(html);if(!m)throw new Error('HiAnime embed page has no window.__P stream config');
  var decoded=hianimeDecodeBlob(m[1],String(ctx.hianimeXorKey||HIANIME_EMBED_KEY)),cfg=hianimeParseConfig(decoded);
  if(!cfg||!cfg.master||!rawIsHttps(cfg.master))return [];
  var playlist=await rawRequestText(cfg.master,{headers:{'User-Agent':RAW_UA,'Referer':refr,'Accept':'*/*'}});
  var parsed=rawParseHlsMaster(playlist,cfg.master);if(!parsed.variants.length)return [];
  var audio=hianimeParseAudioRenditions(playlist,cfg.master);
  // HiAnime's data-type=dub endpoint identifies the presentation lane, but the
  // master playlist must also advertise English audio before RAW exposes DUB.
  if(mode==='dub'&&audio.languages.indexOf('en')<0)return [];
  var streamHeaders={'Referer':refr,'User-Agent':RAW_UA};
  var selectedAudio=audio.tracks.filter(function(track){
    return track.language===(mode==='dub'?'en':'ja');
  }).map(function(track){
    return {
      url:track.url,
      language:track.language,
      title:track.title,
      headers:streamHeaders,
      isDefault:track.isDefault,
      autoSelect:track.autoSelect
    };
  });
  var subtitles=cfg.subtitles.map(function(t){return {url:t.url,lang:t.lang,format:t.format};});
  return [{
    url:cfg.master,type:'m3u8',quality:'Auto',
    headers:streamHeaders,
    subtitles:subtitles,
    externalAudio:selectedAudio,
    availableAudioLanguages:audio.languages,
    name:PROVIDER_NAME+' '+(mode==='dub'?'Dub':'Sub'),
    language:mode==='dub'?'en':'ja'
  }];
}
function hianimeRequestedMode(ctx){
  var value=String(ctx.translationMode||ctx.audioPreference||ctx.preferredAudio||'sub').toLowerCase();
  return value==='sub'||value==='dub'?value:null;
}
// Catalogue API used by RAW's details/search/home UI. The provider's
// aggregate counters are informational only; lane availability is based on
// explicit per-episode data-type evidence, not a contiguous DUB prefix.
async function getAnimeCatalogue(anilistId, mediaType, season, episode, extraArgs) {
  try {
    var ctx = rawEnsureAnimeRequest(rawContext(extraArgs), anilistId, episode || 1);
    if (mediaType !== 'anime' || !/^[0-9]+$/.test(String(ctx.anilistId || anilistId || ''))) return null;
    var anime = await hianimeSelect(ctx);
    if (!anime) return null;
    var base = anime.raw.base || anime.base;
    var body = await rawRequestText(base + '/api/theme/episode/list/' + hianimeSlugNumeric(anime.id), {
      headers: { 'User-Agent': RAW_UA, 'Referer': base + '/', 'Accept': 'application/json, */*' }
    });
    var $ = cheerio.load(hianimeHtmlPayload(body));
    var rawEpisodes = [];
    $('.ep-item').each(function(i, el) {
      var number = Number(String($(el).attr('data-number') || '').trim());
      var id = String($(el).attr('data-id') || '').trim();
      var href = String($(el).attr('href') || '');
      var title = String($(el).attr('title') || '').trim();
      if (id && Number.isFinite(number) && number > 0) rawEpisodes.push({ id: id, number: number, href: href, title: title });
    });
    var seen = {};
    rawEpisodes = rawEpisodes.filter(function(item) {
      if (seen[item.id + '|' + item.number]) return false;
      seen[item.id + '|' + item.number] = true;
      return true;
    }).sort(function(a,b) { return a.number - b.number; });

    // The HiAnime episode-list response is shared by both lanes. An episode is
    // advertised in a lane only after the matching watch page exposes the
    // corresponding data-type server for that exact episode.
    var sub = [], dub = [];
    for (var i = 0; i < rawEpisodes.length; i++) {
      var item = rawEpisodes[i];
      var watchUrl = base + '/watch/' + encodeURIComponent(anime.id) + '?ep=' + encodeURIComponent(item.id);
      var page = await rawRequestText(watchUrl, {
        headers: { 'User-Agent': RAW_UA, 'Referer': base + '/', 'Accept-Language': 'en-US,en;q=0.9' }
      });
      var pageText = hianimeHtmlPayload(page);
      if (/data-type=["']sub["']/i.test(pageText)) sub.push({ id: item.id, number: item.number, title: item.title });
      // DUB also needs explicit English audio in its source HLS inventory; this
      // endpoint check only identifies the exact episode's DUB server option.
      if (/data-type=["']dub["']/i.test(pageText)) dub.push({ id: item.id, number: item.number, title: item.title });
    }
    return {
      providerId: PROVIDER_ID,
      anilistId: String(ctx.anilistId || anilistId),
      title: String(anime.title || ''),
      coverUrl: anime.coverUrl || null,
      sub: { episodes: sub, episodeCount: sub.length, available: sub.length > 0 },
      dub: { episodes: dub, episodeCount: dub.length, available: dub.length > 0 },
      subEpisodes: sub.length,
      dubEpisodes: dub.length
    };
  } catch (error) {
    console.warn('[HiAnime] catalogue unavailable: ' + (error && error.message || error));
    return null;
  }
}

async function getStreams(anilistId,mediaType,season,episode,extraArgs){
  try{
    var ctx=rawEnsureAnimeRequest(rawContext(extraArgs),anilistId,episode);if(mediaType!=='anime'||!/^[0-9]+$/.test(String(ctx.anilistId||anilistId||'')))return [];
    var epNumber=rawEpisodeNumber(ctx);if(!epNumber)return [];
    var selected=await hianimeSelect(ctx);if(!selected)return [];
    // One QuickJS invocation is one lane only. The host calls getStreams independently
    // for SUB and DUB so one mode's discovery/fallback/cache can never satisfy the other.
    var requested=hianimeRequestedMode(ctx);
    if(!requested)return [];
    var episodes=await hianimeEpisodes(selected,requested,ctx);
    var matches=episodes.filter(function(e){return rawSameEpisode(e.number,epNumber);});
    if(matches.length!==1)return [];
    var sources=[];
    try{sources=await hianimeStreams(selected,matches[0],requested,ctx);}
    catch(modeError){console.warn('[HiAnime] '+requested+' lane unavailable: '+(modeError&&modeError.message||modeError));}
    return rawMakeCandidates(ctx,sources,PROVIDER_NAME,epNumber,selected.title+' - Episode '+epNumber);
  }catch(e){console.warn('[HiAnime] '+(e&&e.message||e));return [];}
}
module.exports.getStreams=getStreams;
module.exports.getAnimeCatalogue=getAnimeCatalogue;
module.exports.__test={hianimeParseAudioRenditions:hianimeParseAudioRenditions,hianimeRequestedMode:hianimeRequestedMode};
