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
var PROVIDER_ID='shinden';
var PROVIDER_NAME='Shinden';
var SHINDEN_BASE='https://shinden.pl';
var SHINDEN_API='https://api4.shinden.pl';
var SHINDEN_GUEST_AUTH='X2d1ZXN0XzowLDUsMjEwMDAwMDAsMjU1LDQxNzQyOTM2NDQ%3D';
var SHINDEN_MAX_PAGES=10;
var SHINDEN_ANTIBOT_DELAY=5000;
function shindenBases(ctx){return rawProviderBases(ctx,PROVIDER_ID,SHINDEN_BASE,'shindenBaseUrl');}
function shindenBase(ctx){return shindenBases(ctx)[0];}
function shindenApi(ctx){return String(ctx.shindenApiUrl||SHINDEN_API).replace(/\/+$/,'');}
function shindenAbsolute(base,url){var u=String(url||'').trim();if(!u)return '';if(u.indexOf('//')===0)return 'https:'+u;if(/^https?:/i.test(u))return u;if(u.charAt(0)==='/')return base.replace(/\/+$/,'')+u;return '';}
function shindenParseSearch(html,base){
  var $=cheerio.load(html),rows=[],seen={};
  $('li.sh-tagi-wynik').each(function(i,el){var li=$(el),href=String(li.find('a[href]').first().attr('href')||''),m=/\/(?:series|titles)\/(\d+-[^/?#"\s]+)/.exec(href);if(!m)return;var id=m[1],title=String(li.find('.sh-tagi-nazwa').first().text()||'').trim();if(!id||!title||seen[id])return;seen[id]=1;var ep=String(li.find('[data-episodes]').first().attr('data-episodes')||''),yr=String(li.find('.sh-tagi-rok').first().text()||'').trim(),cover=shindenAbsolute(base,li.find('img').first().attr('src'));rows.push({id:id,title:title,matchTitles:[title],coverUrl:cover,episodeCount:Number(ep)||null,year:Number(yr)||null,base:base});});
  return rows;
}
function shindenParseDetails(html){
  var $=cheerio.load(html),d=$('#description, .title-full-description').first(),synopsis='';
  if(d.length){var p=[];d.find('p').each(function(i,e){var t=rawCleanText($(e).text());if(t)p.push(t);});synopsis=p.join('\n\n')||String(d.text()||'').trim();}
  if(!synopsis)synopsis=String($('meta[property="og:description"]').attr('content')||'').trim();
  var cover=String($('meta[property="og:image"]').attr('content')||'');
  if(!cover){$('script[type="application/ld+json"]').each(function(i,e){if(cover)return;try{var j=JSON.parse($(e).text());function find(o){if(!o||typeof o!=='object')return '';if(typeof o.image==='string')return o.image;for(var k in o){var v=find(o[k]);if(v)return v;}return '';}cover=find(j);}catch(_){}});}
  var mal=/myanimelist\.net\/anime\/(\d+)/.exec(html);return {synopsis:synopsis||null,cover:cover||null,malId:mal?Number(mal[1]):null};
}
function shindenParseEpisodes(html){
  var $=cheerio.load(html),out=[];$('li.ep-row').each(function(i,e){var row=$(e),href=String(row.find('a.ep-row__link[href]').first().attr('href')||''),m=/\/episode\/[^/]+\/view\/(\d+)/.exec(href),n=String(row.find('.ep-row__no').first().text()||'').trim();if(m&&n)out.push({id:m[1],number:n,title:String(row.find('.ep-row__title').first().text()||'').trim()});});return out;
}
function shindenPageCount(html){var $=cheerio.load(html),max=1;$('nav.ep-pages a[href]').each(function(i,e){var m=/[?&]strona=(\d+)/.exec(String($(e).attr('href')||''));if(m)max=Math.max(max,Number(m[1]));});return max;}
function shindenParsePlayers(html){
  var $=cheerio.load(html),script=$('script#episode-players-data').first(),out=[];
  if(script.length){try{var arr=JSON.parse(script.text()).players||[];arr.forEach(function(o){if(!o||!o.online_id||!o.player)return;out.push({onlineId:String(o.online_id),player:String(o.player),audio:String(o.audio||'').toLowerCase(),sub:String(o.sub||'').toLowerCase(),res:Number(String(o.res||'').match(/\d+/)||0)||null,translator:o.translator||null,machine:o.machine===true});});return out;}catch(_){}}
  $('a[data-episode]').each(function(i,e){try{var o=JSON.parse(String($(e).attr('data-episode')||'{}'));if(!o.online_id||!o.player)return;out.push({onlineId:String(o.online_id),player:String(o.player),audio:String(o.lang_audio||'').toLowerCase(),sub:String(o.lang_subs||'').toLowerCase(),res:Number(String(o.max_res||'').match(/\d+/)||0)||null,translator:o.subs_author||null,machine:false});}catch(_){}});return out;
}
function shindenParsePlayerShow(html,base){
  var $=cheerio.load(html),frame=String($('iframe[src]').first().attr('src')||'');
  if(frame){var abs=shindenAbsolute(base||SHINDEN_BASE,frame);return abs?{kind:'embed',url:abs}:{kind:'failure',message:'Unexpected iframe src'};}
  var a=$('a.button-player[href]').first();if(a.length)return {kind:'external',url:String(a.attr('href')),label:String(a.text()||'').trim()};
  return {kind:'failure',message:String($('.player-message, .error').first().text()||'player_show returned no player').trim()};
}
function shindenHostOf(url){try{return new URL(url).hostname.toLowerCase();}catch(_){return '';}}
function shindenExternalReason(name){var n=String(name||'').toLowerCase(),tokens=n.split(/[^a-z0-9]+/).filter(Boolean);if(n.indexOf('mega')>=0)return 'MEGA is end-to-end encrypted and cannot be streamed by this app';var external=['crunchyroll','netflix','disney','amazon','prime','hidive','hbo','apple','muse','bilibili','youtube'];return external.some(function(x){return tokens.includes(x);})?name+' is an external service link, not an embeddable video':null;}
var SHINDEN_PLAYER_HINTS={Sibnet:['sibnet'],Jw:['streamwish','filemoon','vidhide','playerwish','wishembed'],Cda:['cda'],Vk:['vk'],Vidara:['vidara'],Yourupload:['yourupload']};
function shindenByPlayerName(name){var n=String(name||'').toLowerCase();for(var key in SHINDEN_PLAYER_HINTS){if(SHINDEN_PLAYER_HINTS[key].some(function(x){return n.indexOf(x)>=0;}))return key;}return null;}
function shindenByHost(host){
  host=String(host||'').toLowerCase();
  if(host==='sibnet.ru'||host.endsWith('.sibnet.ru'))return 'Sibnet';
  var jw=['streamwish','playerwish','hlswish','wishembed','awish','dwish','swdyu','strwish','sfastwish','flaswish','filemoon','moonplayer','kerapoxy','vidhide','dhtpre','minochinos','streamhide'];
  if(jw.some(function(x){return host.indexOf(x)>=0;}))return 'Jw';
  if(host==='cda.pl'||host.endsWith('.cda.pl'))return 'Cda';
  if(host==='vk.com'||host.endsWith('.vk.com')||host==='vkvideo.ru'||host.endsWith('.vkvideo.ru'))return 'Vk';
  if(host==='yourupload.com'||host.endsWith('.yourupload.com'))return 'Yourupload';
  // Vidara rotates hostnames; its source-page player label is the stable selector.
  if(host.indexOf('vidara')>=0)return 'Vidara';
  return null;
}
function shindenRank(players,mode){return players.filter(function(p){return (p.audio==='pl')===(mode==='dub');}).sort(function(a,b){function native(p){var h=shindenByPlayerName(p.player);return h?2:(shindenExternalReason(p.player)?0:1);}function sub(p){return p.sub==='pl'?3:p.sub==='en'?2:p.sub===''?0:1;}return native(b)-native(a)||sub(b)-sub(a)||(a.machine?0:1)-(b.machine?0:1)||(b.res||0)-(a.res||0);});}
function shindenLabel(p){var audio=p.audio==='pl'?'Polish dub/lektor':p.audio==='jp'?'JP audio':p.audio==='en'?'EN audio':p.audio===''?'audio ?':p.audio.toUpperCase()+' audio',subs=p.sub===''?null:p.sub==='pl'?'PL subs':p.sub==='en'?'EN subs':p.sub.toUpperCase()+' subs';return [audio,subs].filter(Boolean).join(' + ');}
function shindenResolveJw(html,embedUrl){
  var packed=/\}\s*\(\s*'((?:[^'\\]|\\.)*?)'\s*,\s*(\d+)\s*,\s*\d+\s*,\s*'([^']*)'\s*(?:\.split\('\|'\))?\s*\)\s*\)/s.exec(html),text=html;
  if(packed){var code=packed[1].replace(/\\'/g,"'"),base=Number(packed[2]),keys=packed[3].split('|'),alphabet='0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';text+='\n'+code.replace(/\b\w+\b/g,function(w){var n=0;for(var i=0;i<w.length;i++){var x=alphabet.indexOf(w.charAt(i));if(x<0||x>=base)return w;n=n*base+x;}return n<keys.length&&keys[n]?keys[n]:w;});}
  var raw=null,hit=/(?:"?sources"?)\s*:\s*\[\s*\{[^}]*"?file"?\s*:\s*["']([^"']+\.(?:mp4|m3u8)[^"']*)["']/s.exec(text);if(hit)raw=hit[1];
  if(!raw){var h={},re=/"hls([234]?)"\s*:\s*"([^"]+\.m3u8[^"]*)"/g;while((hit=re.exec(text))!==null)h[hit[1]]=hit[2];raw=h['4']||h['3']||h['2']||h[''];}
  if(!raw){hit=/"?file"?\s*:\s*["']([^"']{20,}\.(?:mp4|m3u8)[^"']*)["']/.exec(text);if(hit)raw=hit[1];}
  if(!raw)return null;var url=rawAbsolute(embedUrl,raw.replace(/\\\//g,'/'));return rawIsHttps(url)?url:null;
}
function shindenCdaDecrypt(input){var a=String(input||'');['_XDDD','_CDA','_ADC','_CXD','_QWE','_Q5','_IKSDE'].forEach(function(x){a=a.split(x).join('');});try{a=decodeURIComponent(a.replace(/\+/g,' '));}catch(_){}var out='';for(var i=0;i<a.length;i++){var c=a.charCodeAt(i);out+=c>=33&&c<=126?String.fromCharCode(33+(c+14)%94):a.charAt(i);}a=out.replace(/\.cda\.mp4/g,'').replace(/\.2cda\.pl/g,'.cda.pl').replace(/\.3cda\.pl/g,'.cda.pl');return a.indexOf('/upstream')>=0?'https://'+a.replace('/upstream','.mp4/upstream'):'https://'+a+'.mp4';}
function shindenResolveCda(html){var $=cheerio.load(html),raw=String($('[player_data]').first().attr('player_data')||'');if(!raw){var m=/player_data\s*=\s*(?:'([\s\S]*?)'|"([\s\S]*?)")/.exec(html);if(m)raw=m[1]||m[2];}if(!raw)return null;try{var data=JSON.parse(raw),video=data.video||{},file=video.file,height=Number(video.height||String(video.quality||'').match(/\d{3,4}/)||0)||null;if(file&&file!=='None'){var url=/^https?:/i.test(file)?file:shindenCdaDecrypt(file);return {url:url,quality:height?String(height)+'p':'Auto',type:/\.m3u8/i.test(url)?'m3u8':'mp4',headers:{'Referer':'https://ebd.cda.pl/','User-Agent':RAW_UA}};}if(video.manifest_apple&&/^https:\/\//i.test(video.manifest_apple))return {url:video.manifest_apple,quality:'Auto',type:'m3u8',headers:{'Referer':'https://ebd.cda.pl/','User-Agent':RAW_UA}};}catch(_){}return null;}
function shindenResolveVk(html){var mp4=[],m,re=/"url(\d{3,4})"\s*:\s*"([^"]+)"/g;while((m=re.exec(html))!==null){var url=m[2].replace(/\\\//g,'/').replace(/\\u0026/g,'&');if(rawIsHttps(url))mp4.push({url:url,quality:m[1]+'p',type:'mp4',headers:{'Referer':'https://vk.com/','User-Agent':RAW_UA}});}mp4.sort(function(a,b){return Number(b.quality.replace('p',''))-Number(a.quality.replace('p',''));});if(mp4.length)return mp4;m=/"hls"\s*:\s*"([^"]+)"/.exec(html);if(m){var h=m[1].replace(/\\\//g,'/').replace(/\\u0026/g,'&');if(rawIsHttps(h))return [{url:h,quality:'Auto',type:'m3u8',headers:{'Referer':'https://vk.com/','User-Agent':RAW_UA}}];}return [];}
async function shindenResolveHost(embedUrl,referer,playerName,ctx){
  var host=shindenHostOf(embedUrl),which=shindenByHost(host)||shindenByPlayerName(playerName);if(!which)throw new Error('Unsupported Shinden host '+host);
  if(which==='Vidara'){var vm=/^(https:\/\/[^/]+)\/(?:e|d|f|v)\/([A-Za-z0-9_-]+)/.exec(embedUrl);if(!vm)throw new Error('Vidara: unrecognised embed URL');var body=await rawRequestText(vm[1]+'/api/stream',{method:'POST',headers:{'User-Agent':RAW_UA,'Referer':embedUrl,'Origin':vm[1],'Content-Type':'application/json'},body:JSON.stringify({filecode:vm[2],device:'web'})});var vj=JSON.parse(body),vs=vj.streaming_url;if(!rawIsHttps(vs))throw new Error('Vidara: no streaming_url');return [{url:vs,type:/\.m3u8/i.test(vs)?'m3u8':'mp4',quality:'Auto',headers:{'Referer':embedUrl,'Origin':vm[1],'User-Agent':RAW_UA}}];}
  var page=await rawRequestText(embedUrl,{headers:{'User-Agent':RAW_UA,'Referer':referer||SHINDEN_BASE+'/'} });
  if(which==='Sibnet'){var sm=/player\.src\(\s*\[\s*\{\s*src\s*:\s*["']([^"']+\.mp4[^"']*)["']/.exec(page)||/src\s*:\s*["'](\/v\/[^"']+\.mp4[^"']*)["']/.exec(page);if(!sm)throw new Error('Sibnet: no mp4 source');var su=rawAbsolute(embedUrl,sm[1]);if(!rawIsHttps(su))throw new Error('Sibnet URL rejected');return [{url:su,type:'mp4',quality:'Auto',headers:{'Referer':'https://video.sibnet.ru/','User-Agent':RAW_UA}}];}
  if(which==='Jw'){var ju=shindenResolveJw(page,embedUrl);if(!ju)throw new Error('JWPlayer host: no video URL');var origin=new URL(embedUrl).origin+'/';return [{url:ju,type:/\.m3u8/i.test(ju)?'m3u8':'mp4',quality:'Auto',headers:{'Referer':origin,'User-Agent':RAW_UA}}];}
  if(which==='Cda'){var cs=shindenResolveCda(page);if(!cs)throw new Error('CDA: no playable file in player_data');return [cs];}
  if(which==='Vk'){var vk=shindenResolveVk(page);if(!vk.length)throw new Error('VK: no playable URL');return vk;}
  if(which==='Yourupload'){var ym=/property=["']og:video["']\s+content=["']([^"']+)["']/.exec(page)||/file\s*:\s*['"](https?:\/\/[^'"]+\.mp4[^'"]*)['"]/.exec(page);if(!ym)throw new Error('YourUpload: no video URL');var yu=ym[1].replace(/&amp;/g,'&');if(!rawIsHttps(yu))throw new Error('YourUpload URL rejected');return [{url:yu,type:'mp4',quality:'Auto',headers:{'Referer':embedUrl,'User-Agent':RAW_UA}}];}
  throw new Error('Unsupported Shinden extractor');
}
async function shindenSearch(q,ctx){
  return rawWithMirrors(shindenBases(ctx),async function(base){var url=base+'/series?search='+encodeURIComponent(String(q).trim());var html=await rawRequestText(url,{headers:{'User-Agent':RAW_UA,'Accept-Language':'pl-PL,pl;q=0.9,en-US;q=0.8,en;q=0.7','Referer':base+'/'} });return shindenParseSearch(html,base);});
}
async function shindenSeriesPage(id,ctx,row){
  if(!/^\d+-[A-Za-z0-9._~-]+$/.test(String(id)))throw new Error('Unsupported Shinden ID');
  var bases=row&&row.base?[row.base].concat(shindenBases(ctx).filter(function(x){return x!==row.base;})):shindenBases(ctx),last=null;
  for(var b=0;b<bases.length;b++){
    var base=bases[b];
    for(var k=0;k<2;k++){
      var kind=k===0?'series':'titles';
      try{var html=await rawRequestText(base+'/'+kind+'/'+id,{headers:{'User-Agent':RAW_UA,'Referer':base+'/'} }),parsed=shindenParseDetails(html),$=cheerio.load(html),title=String($('h1').first().text()||$('meta[property="og:title"]').attr('content')||id).trim();return {id:id,kind:kind,title:title,matchTitles:[title],raw:{html:html,base:base,kind:kind},synopsis:parsed.synopsis,coverUrl:shindenAbsolute(base,parsed.cover),malId:parsed.malId,base:base};}
      catch(e){last=e;if(e&&e.statusCode===404)continue;if(rawIsMirrorRetryable(e))break;throw e;}
    }
  }
  throw last||new Error('Shinden page not found');
}
async function shindenSelect(ctx){return rawSelectAnime(ctx,PROVIDER_ID,PROVIDER_NAME,function(q){return shindenSearch(q,ctx);},function(id,row){return shindenSeriesPage(id,ctx,row);});}
async function shindenEpisodes(anime,ctx){
  var base=anime.base||anime.raw.base,kind=anime.kind||anime.raw.kind;
  var first=await rawRequestText(base+'/'+kind+'/'+anime.id+'/episodes?na_stronie=100',{headers:{'User-Agent':RAW_UA,'Referer':base+'/'} });
  var rows=shindenParseEpisodes(first),pages=Math.min(shindenPageCount(first),SHINDEN_MAX_PAGES);
  for(var p=2;p<=pages;p++){var html=await rawRequestText(base+'/'+kind+'/'+anime.id+'/episodes?na_stronie=100&strona='+p,{headers:{'User-Agent':RAW_UA,'Referer':base+'/'} });rows=rows.concat(shindenParseEpisodes(html));}
  var seen={};rows=rows.filter(function(e){if(seen[e.id])return false;seen[e.id]=1;return true;}).reverse();if(!rows.length)throw new Error('Shinden lists no episodes with players');return rows;
}
async function shindenResolveShow(base,onlineId,ctx){
  var api=shindenApi(ctx),auth='auth='+SHINDEN_GUEST_AUTH;
  await rawRequestText(api+'/xhr/'+encodeURIComponent(onlineId)+'/player_load?'+auth,{headers:{'User-Agent':RAW_UA,'Referer':base+'/','Accept':'*/*'} });
  await rawSleep(Number(ctx.shindenAntibotDelayMs||SHINDEN_ANTIBOT_DELAY));
  var html=await rawRequestText(api+'/xhr/'+encodeURIComponent(onlineId)+'/player_show?'+auth+'&width=0&height=-1',{headers:{'User-Agent':RAW_UA,'Referer':base+'/','Accept':'*/*'} });
  return shindenParsePlayerShow(html,base);
}
async function shindenStreams(anime,ep,mode,ctx){
  var base=anime.base||anime.raw.base,page=await rawRequestText(base+'/episode/'+anime.id+'/view/'+ep.id,{headers:{'User-Agent':RAW_UA,'Referer':base+'/','Accept-Language':'pl-PL,pl;q=0.9,en-US;q=0.8,en;q=0.7'} });
  var players=shindenParsePlayers(page),ranked=shindenRank(players,mode);if(!ranked.length)return [];
  var skipped=[],attempts=0,max=Number(ctx.shindenMaxResolveAttempts||3);
  for(var i=0;i<ranked.length;i++){
    var p=ranked[i],external=shindenExternalReason(p.player);if(external){skipped.push(p.player+': '+external);continue;}
    if(attempts>=max){skipped.push(p.player+': not tried (attempt limit)');continue;}attempts++;
    try{
      var show=await shindenResolveShow(base,p.onlineId,ctx);
      if(show.kind==='external'){skipped.push(p.player+': external link '+(show.label||show.url));continue;}
      if(show.kind!=='embed'){skipped.push(p.player+': '+show.message);continue;}
      var sources=await shindenResolveHost(show.url,base+'/',p.player,ctx);
      return sources.map(function(s){if(!s.quality&&p.res)s.quality=String(p.res)+'p';s.name=PROVIDER_NAME+' '+shindenLabel(p);if(!s.language&&p.audio==='pl')s.language='pl';else if(!s.language&&p.audio==='jp')s.language='ja';else if(!s.language&&p.audio==='en')s.language='en';return s;});
    }catch(e){if(e&&e.code==='RAW_USER_ACTION_REQUIRED')throw e;skipped.push(p.player+': '+(e&&e.message||e));}
  }
  console.warn('[Shinden] No playable source: '+skipped.join('; '));return [];
}
async function getStreams(anilistId,mediaType,season,episode,extraArgs){
  try{var ctx=rawEnsureAnimeRequest(rawContext(extraArgs),anilistId,episode);if(mediaType!=='anime'||!/^[0-9]+$/.test(String(ctx.anilistId||anilistId||'')))return [];var epNumber=rawEpisodeNumber(ctx);if(!epNumber)return [];
    var anime=await shindenSelect(ctx);if(!anime)return [];var mode=rawIsDub(ctx)?'dub':'sub',episodes=await shindenEpisodes(anime,ctx);
    var matches=episodes.filter(function(e){return rawSameEpisode(e.number,epNumber);});if(matches.length!==1)return [];
    var sources=await shindenStreams(anime,matches[0],mode,ctx);return rawMakeCandidates(ctx,sources,PROVIDER_NAME,epNumber,anime.title+' - Episode '+epNumber);
  }catch(e){console.warn('[Shinden] '+(e&&e.message||e));return [];}
}
module.exports.getStreams=getStreams;
