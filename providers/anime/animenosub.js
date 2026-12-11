'use strict';

var cheerio = require('cheerio');
var BASE_URL = 'https://animenosub.to';
var UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
var EMBED_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
var STREAMWISH_HOSTS = ['streamwish.com','swdyu.com','niramirus.com','medixiru.com','filemoon.sx'];

function context(extra) {
  var base = globalThis.__CALL_ARGS__ || {};
  var out = {};
  Object.keys(base).forEach(function(key){ out[key] = base[key]; });
  if (extra && typeof extra === 'object') Object.keys(extra).forEach(function(key){ out[key] = extra[key]; });
  return out;
}
function absoluteUrl(base, value) {
  var raw = String(value || '').trim().replace(/&amp;/g, '&').replace(/\\\//g, '/');
  if (!raw) return '';
  try { return new URL(raw, base).href; } catch (_) { return /^https?:\/\//i.test(raw) ? raw : ''; }
}
function isHttps(value) { return typeof value === 'string' && /^https:\/\/[^\s]+$/i.test(value); }
function unique(values) { return values.filter(function(value,index,all){ return value && all.indexOf(value) === index; }); }
function cleanText(value) { return String(value || '').replace(/\s+/g,' ').trim(); }
function normalizeTitle(value) {
  var text = cleanText(value).toLowerCase();
  try { text = text.normalize('NFKC'); } catch (_) {}
  text = text
    .replace(/\b(?:season|series|part|cour)\s*0*\d+\b|\b\d+(?:st|nd|rd|th)\s+season\b|\b(?:tv|ova|ona|special|movie)\s*\d*\b/gi,' ')
    .replace(/\b(?:the complete|complete|uncensored|remastered|hd|1080p|720p)\b/gi,' ')
    .replace(/[^\w\s]/g,' ')
    .replace(/\s+/g,' ').trim();
  try { text = text.normalize('NFD').replace(/[\u0300-\u036f]/g,''); } catch (_) {}
  return text;
}
function diceTokens(a,b) {
  var at = unique(a.split(' ').filter(Boolean)), bt = unique(b.split(' ').filter(Boolean));
  if (!at.length || !bt.length) return 0;
  var common = at.filter(function(token){return bt.indexOf(token)>=0;}).length;
  return 2 * common / (at.length + bt.length);
}
function diceBigrams(a,b) {
  if (a.length < 2 || b.length < 2) return 0;
  var counts = Object.create(null), totalA = a.length - 1, totalB = b.length - 1;
  for (var i=0;i<totalA;i++){ var gram=a.slice(i,i+2); counts[gram]=(counts[gram]||0)+1; }
  var intersection=0;
  for (var j=0;j<totalB;j++){ var g=b.slice(j,j+2); if(counts[g]>0){intersection++;counts[g]--;} }
  return 2*intersection/(totalA+totalB);
}
function titleScore(targets,candidate) {
  var targetNames = (Array.isArray(targets)?targets:[targets]).map(normalizeTitle).filter(Boolean);
  var candidateNames = (Array.isArray(candidate)?candidate:[candidate]).map(normalizeTitle).filter(Boolean);
  var best=0;
  targetNames.forEach(function(a){
    candidateNames.forEach(function(b){
      if(a===b){best=Math.max(best,1);return;}
      if(!a||!b)return;
      var containment = a.length>=5 && b.length>=5 && (a.indexOf(b+' ')===0 || a.endsWith(' '+b) || b.indexOf(a+' ')===0 || b.endsWith(' '+a)) ? 0.86 : 0;
      best=Math.max(best,containment,diceTokens(a,b)*0.92,diceBigrams(a,b)*0.92);
    });
  });
  return Math.min(best,1);
}
function addAlias(list,value) {
  if (typeof value === 'string') { var clean=value.trim(); if(clean && list.indexOf(clean)<0 && list.length<16) list.push(clean); }
  else if (Array.isArray(value)) value.forEach(function(item){addAlias(list,item);});
  else if (value && typeof value === 'object') ['english','romaji','native','userPreferred','title','name'].forEach(function(key){addAlias(list,value[key]);});
}
function aliasesFrom(ctx) {
  var out=[];
  addAlias(out,ctx.title); addAlias(out,ctx.originalTitle); addAlias(out,ctx.titleEnglish);
  addAlias(out,ctx.titleRomaji); addAlias(out,ctx.titleNative); addAlias(out,ctx.englishTitle);
  addAlias(out,ctx.romajiTitle); addAlias(out,ctx.nativeTitle);
  addAlias(out,ctx.titles); addAlias(out,ctx.aliases); addAlias(out,ctx.synonyms);
  addAlias(out,ctx.alternativeTitles);
  return out.slice(0,12);
}
async function fetchText(url, options) {
  options=options||{};
  var headers=Object.assign({'User-Agent':UA,'Referer':BASE_URL+'/'},options.headers||{});
  var response=await fetch(url,{method:options.method||'GET',headers:headers,body:options.body,redirect:'follow'});
  var body=await response.text();
  if(!response.ok) throw new Error('HTTP '+response.status+' '+url);
  return body;
}
async function fetchJson(url, options) {
  var body=await fetchText(url,options);
  try { return JSON.parse(body); } catch(error){ throw new Error('Invalid JSON from '+url); }
}
function getTitlesFromGraphQL(json) {
  var media=json&&json.data&&json.data.Media;
  if(!media)return [];
  var title=media.title||{};
  return unique([title.english,title.romaji,title.userPreferred,title.native].concat(media.synonyms||[]).map(cleanText).filter(Boolean));
}
async function fetchAniListTitles(id) {
  if(!/^\d+$/.test(String(id||'')))return [];
  var body=JSON.stringify({
    query:'query ($id: Int) { Media(id: $id, type: ANIME) { title { english romaji userPreferred native } synonyms } }',
    variables:{id:Number(id)}
  });
  try {
    var response=await fetch('https://graphql.anilist.co',{
      method:'POST',
      headers:{'User-Agent':UA,'Accept':'application/json','Content-Type':'application/json'},
      body:body
    });
    if(!response.ok)return [];
    return getTitlesFromGraphQL(await response.json());
  } catch(_){return [];}
}
function searchRows(html,pageUrl,targets) {
  var $=cheerio.load(html),rows=[];
  $('article, div.bsx, div.result-item, div.animposx').each(function(){
    var item=$(this);
    var anchor=item.find('a[href*="/anime/"], a[href*="/series/"], a[href]').first();
    var href=anchor.attr('href')||'';
    var title=cleanText(anchor.attr('title')||item.find('.title, .entry-title, h2, h3').first().text()||anchor.text());
    var image=item.find('img').first();
    var cover=image.attr('data-src')||image.attr('src')||'';
    var full=absoluteUrl(pageUrl,href);
    var slug='';
    try { slug=new URL(full).pathname.replace(/\/+$/,'').split('/').pop(); } catch(_){}
    if(!slug || !title)return;
    rows.push({slug:slug,title:title,coverUrl:absoluteUrl(pageUrl,cover),score:titleScore(targets,[title])});
  });
  return rows;
}
function searchQueries(titles) {
  var queries=titles.slice(0,4);
  titles.forEach(function(title){
    var clean=String(title).replace(/\([^)]*\)/g,' ').replace(/\b(?:season|part|cour)\s*\d+\b/gi,' ').replace(/[^\p{L}\p{N}\s]/gu,' ').replace(/\s+/g,' ').trim();
    if(clean && queries.indexOf(clean)<0 && queries.length<4)queries.push(clean);
    var words=clean.split(' ').filter(Boolean);
    if(words.length>3){var first=words.slice(0,3).join(' ');if(queries.indexOf(first)<0 && queries.length<4)queries.push(first);}
  });
  return unique(queries).slice(0,4);
}
async function searchAnime(titles) {
  var queries=searchQueries(titles);
  var results=await Promise.all(queries.map(async function(query){
    var url=BASE_URL+'/?s='+encodeURIComponent(query);
    try{return searchRows(await fetchText(url),url,titles);}
    catch(error){console.warn('[Animenosub] search failed: '+(error&&error.message||error));return [];}
  }));
  var bySlug=Object.create(null);
  results.flat().forEach(function(item){
    var prev=bySlug[item.slug];
    if(!prev||item.score>prev.score)bySlug[item.slug]=item;
  });
  var ranked=Object.keys(bySlug).map(function(key){return bySlug[key];}).sort(function(a,b){return b.score-a.score;});
  if(!ranked.length || ranked[0].score<0.68)return null;
  if(ranked[1] && ranked[0].score-ranked[1].score<0.025 && ranked[0].score<0.94)return null;
  return ranked[0];
}
function getEpisodeRows(html,pageUrl) {
  var $=cheerio.load(html),rows=[];
  $('ul.eplister li a, div.eplister li a').each(function(){
    var anchor=$(this),href=absoluteUrl(pageUrl,anchor.attr('href'));
    var episodeText=anchor.find('div.epl-num').text()||anchor.find('span.num').text()||anchor.text();
    var number=Number((String(episodeText).match(/\d+/)||[])[0]||rows.length+1);
    var title=cleanText(anchor.find('div.epl-title').text())||'Episode '+number;
    if(href)rows.push({number:number,url:href,title:title});
  });
  if(!rows.length){
    $('div.episodelist ul li a').each(function(){
      var anchor=$(this),href=absoluteUrl(pageUrl,anchor.attr('href'));
      var number=Number((anchor.text().match(/\d+/)||[])[0]||rows.length+1);
      if(href)rows.push({number:number,url:href,title:'Episode '+number});
    });
  }
  var seen=Object.create(null);
  return rows.filter(function(row){if(seen[row.number])return false;seen[row.number]=1;return true;})
    .sort(function(a,b){return a.number-b.number;});
}
function decodeEmbedValue(value,base) {
  var raw=String(value||'').trim();
  if(!raw)return '';
  if(raw.indexOf('//')===0)return 'https:'+raw;
  if(/^https?:\/\//i.test(raw))return raw;
  try {
    var decoded=new TextDecoder().decode(Uint8Array.from(atob(raw),function(c){return c.charCodeAt(0); })).trim();
    if(decoded.indexOf('//')===0)return 'https:'+decoded;
    if(/^https?:\/\//i.test(decoded))return decoded;
    var $=cheerio.load(decoded),src=$('iframe[src], iframe[data-src]').first().attr('src')||$('iframe').first().attr('data-src');
    if(src)return absoluteUrl(base,src);
  } catch(_){}
  return '';
}
async function playerAjax(id,post,type) {
  var body='action=player_ajax&id='+encodeURIComponent(id);
  if(post)body+='&post='+encodeURIComponent(post);
  if(type)body+='&type='+encodeURIComponent(type);
  try {
    var html=await fetchText(BASE_URL+'/wp-admin/admin-ajax.php',{
      method:'POST',
      headers:{'Content-Type':'application/x-www-form-urlencoded; charset=UTF-8','X-Requested-With':'XMLHttpRequest','Referer':BASE_URL+'/'},
      body:body
    });
    var json=JSON.parse(html),embed=json.html||json.embed||json.url||json.data||'';
    return decodeEmbedValue(embed,BASE_URL);
  } catch(error){console.warn('[Animenosub] server AJAX failed: '+(error&&error.message||error));return '';}
}
async function getEmbedSources(episodeUrl) {
  var html=await fetchText(episodeUrl),$=cheerio.load(html),embeds=[],seen=Object.create(null);
  function add(url,name){
    var value=decodeEmbedValue(url,episodeUrl);
    if(!value || !isHttps(value) || seen[value])return;
    seen[value]=1;embeds.push({url:value,server:cleanText(name)||'Server'});
  }
  $('option[value], option[data-embed], li[data-embed], li[data-src], div[data-embed], .server-item[data-embed]').each(function(){
    var item=$(this),name=cleanText(item.text()),value=item.attr('data-embed')||item.attr('data-src')||item.attr('value')||'';
    if(!name || /select video server/i.test(name))return;
    add(value,name);
  });
  var ajaxItems=[];
  $('div.server-item[data-id]').each(function(){
    var item=$(this);
    ajaxItems.push({
      id:item.attr('data-id')||'',
      post:item.attr('data-post')||'',
      type:item.attr('data-type')||'',
      name:cleanText(item.text())||'Server'
    });
  });
  var ajaxResults=await Promise.all(ajaxItems.map(function(item){return playerAjax(item.id,item.post,item.type).then(function(url){return {url:url,name:item.name};});}));
  ajaxResults.forEach(function(item){if(item.url)add(item.url,item.name);});
  $('iframe[src], iframe[data-src]').each(function(){
    var item=$(this),src=item.attr('src')||item.attr('data-src')||'';
    if(/facebook\.com|disqus\.com/i.test(src))return;
    var full=absoluteUrl(episodeUrl,src);
    var host=String(full).toLowerCase();
    var name=/vidmoly/.test(host)?'VidMoly':/upn\.one/.test(host)?'Nova':/bysesayeveum|filemoon|fmoon|moonembed|moonplayer|byse/.test(host)?'Moon':/vtbe|vtube/.test(host)?'Vtube':/wolfstream/.test(host)?'WolfStream':/streamwish|swdyu|niramirus|medixiru/.test(host)?'StreamWish':'Direct';
    add(full,name);
  });
  return embeds;
}
function extractSubtitles(text,base) {
  var regex=/file\s*:\s*["']([^"']+)["']\s*,\s*label\s*:\s*["']([^"']+)["']/gi,out=[],match;
  while((match=regex.exec(String(text||'')))!==null){
    var url=absoluteUrl(base,match[1]);
    if(isHttps(url))out.push({url:url,lang:match[2]||'Subtitle',format:/\.srt(?:[?#]|$)/i.test(url)?'srt':'vtt'});
  }
  return out.filter(function(item,index,all){return all.findIndex(function(other){return other.url===item.url;})===index;});
}
function extractSourceUrls(text) {
  var urls=[],regex=/https?:\/\/[^"'\\\s]+?\.(?:m3u8|mpd|mp4)(?:\?[^"'\\\s]*)?/gi,match;
  while((match=regex.exec(String(text||'')))!==null)if(isHttps(match[0]))urls.push(match[0].replace(/&amp;/g,'&'));
  return unique(urls);
}
function extractSourcesBlock(script) {
  var match=/sources\s*:\s*(.+?]),/is.exec(String(script||''));
  if(!match)return [];
  var urls=[],regex=/file\s*:\s*["']([^"']+)["']/g,m;
  while((m=regex.exec(match[1]))!==null)if(isHttps(m[1]))urls.push(m[1]);
  return unique(urls);
}
function unpackPacked(source) {
  var packed=String(source||'');
  var match=/eval\s*\(\s*function\s*\(p,a,c,k,e,d\)\s*\{[\s\S]*?\}\s*\(\s*'((?:\\.|[^'])*)'\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*'((?:\\.|[^'])*)'\.split\('\|'\)/i.exec(packed);
  if(!match)return packed;
  var payload=match[1].replace(/\\'/g,"'").replace(/\\\\/g,'\\');
  var radix=Math.max(2,Math.min(62,Number(match[2])));
  var count=Number(match[3]);
  var symbols=match[4].split('|');
  function encode(num,base){
    var chars='0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ',out='';
    do{out=chars.charAt(num%base)+out;num=Math.floor(num/base);}while(num>0);
    return out;
  }
  var decoded=payload;
  for(var i=count-1;i>=0;i--){
    if(symbols[i])decoded=decoded.replace(new RegExp('\\b'+encode(i,radix)+'\\b','g'),symbols[i]);
  }
  return decoded;
}
function normalizeAudioLanguage(value) {
  var raw=String(value||'').trim().toLowerCase().replace(/_/g,'-');
  if(/^(en|eng|english)(-|$)/.test(raw)||raw.indexOf('english')>=0)return 'en';
  if(/^(ja|jpn|japanese)(-|$)/.test(raw)||raw.indexOf('japanese')>=0)return 'ja';
  return '';
}
function parseHlsAudioLanguageInventory(text) {
  var lines=String(text||'').split(/\r?\n/),languages=[];
  lines.forEach(function(line){
    line=String(line||'').trim();
    if(line.indexOf('#EXT-X-MEDIA:')!==0||!/\bTYPE=AUDIO\b/i.test(line))return;
    var attrs={},regex=/([A-Z0-9-]+)=(?:"([^"]*)"|([^,]*))/g,match;
    while((match=regex.exec(line.substring(line.indexOf(':')+1)))!==null){
      attrs[match[1].toUpperCase()]=(match[2]||match[3]||'').trim();
    }
    var lang=normalizeAudioLanguage(attrs.LANGUAGE||attrs.NAME||'');
    if(lang&&languages.indexOf(lang)<0)languages.push(lang);
  });
  return languages;
}
function parseMpdAudioLanguageInventory(text) {
  var source=String(text||''),languages=[],regex=/<AdaptationSet\b([^>]*)>/ig,match;
  while((match=regex.exec(source))!==null){
    var attrs=match[1],isAudio=/contentType\s*=\s*["']audio["']/i.test(attrs)||
      /mimeType\s*=\s*["']audio\//i.test(attrs);
    if(!isAudio)continue;
    var langMatch=/\blang\s*=\s*["']([^"']+)["']/i.exec(attrs);
    var lang=normalizeAudioLanguage(langMatch&&langMatch[1]);
    if(lang&&languages.indexOf(lang)<0)languages.push(lang);
  }
  return languages;
}
async function verifyCandidateAudioInventory(candidate, requestedMode) {
  var path=String(candidate.url||'').split(/[?#]/)[0].toLowerCase();
  var languages=[];
  if(path.endsWith('.m3u8')){
    try {
      var playlist=await fetchText(candidate.url,{headers:candidate.headers||{'Referer':BASE_URL+'/','User-Agent':EMBED_UA}});
      languages=parseHlsAudioLanguageInventory(playlist);
    } catch(error) {
      if(requestedMode==='dub')return null;
      return candidate;
    }
  }else if(path.endsWith('.mpd')){
    try {
      var mpd=await fetchText(candidate.url,{headers:candidate.headers||{'Referer':BASE_URL+'/','User-Agent':EMBED_UA}});
      languages=parseMpdAudioLanguageInventory(mpd);
    }catch(error){
      if(requestedMode==='dub')return null;
      return candidate;
    }
  }else{
    // Direct MP4 does not expose a trustworthy language inventory to this JS host.
    // Do not claim DUB from a server label alone.
    if(requestedMode==='dub')return null;
    return candidate;
  }

  if(requestedMode==='dub'&&!languages.includes('en'))return null;
  if(requestedMode==='sub'&&languages.length>0&&!languages.includes('ja'))return null;
  return Object.assign({},candidate,{availableAudioLanguages:languages});
}
function makeCandidate(ctx, anime, episode, server, source) {
  if(!source || !isHttps(source.url))return null;
  var url=source.url,type=/\.m3u8(?:[?#]|$)/i.test(url)?'m3u8':/\.mpd(?:[?#]|$)/i.test(url)?'mpd':'mp4';
  var label=String(server.server||'');
  var matches=unique((label.match(/(?<![a-z])(?:soft[-_ ]?sub|subbed|sub|dubbed|dub)(?![a-z])/ig)||[]).map(function(x){return /dub/i.test(x)?'dub':'sub';}));
  var lane=matches.length===1?(matches[0]==='dub'?'dub':'sub'):null;
  return {
    name:label ? label+' '+(source.name||'') : 'Animenosub',
    title:anime.title+' - Episode '+episode,
    rawTitle:anime.title,
    url:url,
    type:type,
    quality:'Auto',
    provider:'animenosub',
    headers:source.headers||{'Referer':source.referer||server.url||BASE_URL+'/','User-Agent':EMBED_UA},
    subtitles:source.subtitles||[],
    anilistId:String(ctx.anilistId||''),
    mediaType:'anime',
    season:Number(ctx.season)>0?Number(ctx.season):1,
    episode:episode,
    episodeNumber:episode,
    animePlaybackMode:lane
  };
}
function decodeBase64Url(value) {
  var clean=String(value||'').replace(/-/g,'+').replace(/_/g,'/');
  while(clean.length%4)clean+='=';
  return Uint8Array.from(atob(clean),function(ch){return ch.charCodeAt(0);});
}
function encodeHex(bytes) {
  var result='';for(var i=0;i<bytes.length;i++)result+=('0'+bytes[i].toString(16)).slice(-2);return result;
}
function decodeHex(hex) {
  var clean=String(hex||'').trim();
  if(!clean || clean.length%2 || !/^[0-9a-f]+$/i.test(clean))throw new Error('Invalid hex');
  var result=new Uint8Array(clean.length/2);
  for(var i=0;i<result.length;i++)result[i]=parseInt(clean.slice(i*2,i*2+2),16);
  return result;
}
async function decryptAesCbc(cipherHex,keyHex,ivHex) {
  var key=await crypto.subtle.importKey('raw',decodeHex(keyHex),{name:'AES-CBC'},false,['decrypt']);
  var clear=await crypto.subtle.decrypt({name:'AES-CBC',iv:decodeHex(ivHex)},key,decodeHex(cipherHex));
  return new TextDecoder().decode(new Uint8Array(clear));
}
async function decryptAesGcm(keyParts,iv,payload) {
  var first=decodeBase64Url(keyParts[0]),second=decodeBase64Url(keyParts[1]);
  var keyBytes=new Uint8Array(first.length+second.length);
  keyBytes.set(first,0);keyBytes.set(second,first.length);
  var key=await crypto.subtle.importKey('raw',keyBytes,{name:'AES-GCM'},false,['decrypt']);
  var clear=await crypto.subtle.decrypt({name:'AES-GCM',iv:decodeBase64Url(iv),tagLength:128},key,decodeBase64Url(payload));
  return new TextDecoder().decode(new Uint8Array(clear));
}
async function extractNova(url,server) {
  var idMatch=/(?:upn\.one\/(?:e|v|embed)\/|upn\.one\/#|[?&]id=|upn\.one\/)([A-Za-z0-9_-]+)/i.exec(url);
  var id=idMatch&&idMatch[1];if(!id)return [];
  var apiUrls=[
    'https://nova.upn.one/api/v1/video?id='+encodeURIComponent(id)+'&w=1920&h=1080&r=',
    'https://upn.one/api/v1/video?id='+encodeURIComponent(id)+'&w=1920&h=1080&r=',
    'https://upn.one/api/v1/video?id='+encodeURIComponent(id),
    'https://nova.upn.one/api/v1/video?id='+encodeURIComponent(id)
  ];
  for(var i=0;i<apiUrls.length;i++){
    try {
      var encrypted=await fetchText(apiUrls[i],{headers:{'Referer':'https://upn.one/','Origin':'https://upn.one','Accept':'*/*','User-Agent':EMBED_UA}});
      var clear=await decryptAesCbc(encrypted,'6b69656d7469656e6d75613931316361','313233343536373839306f6975797472');
      var json=JSON.parse(clear),urlValue=json.cf||json.source||json.file||json.url||(json.sources&&json.sources[0]&&(json.sources[0].file||json.sources[0].url));
      if(isHttps(urlValue))return [{url:urlValue,headers:{'Referer':'https://upn.one/','User-Agent':EMBED_UA},referer:'https://upn.one/',subtitles:[],name:'Nova'}];
      var found=extractSourceUrls(clear);if(found.length)return found.map(function(value){return {url:value,headers:{'Referer':'https://upn.one/','User-Agent':EMBED_UA},name:'Nova'};});
    } catch(_){}
  }
  try {
    var html=await fetchText(url,{headers:{'Referer':BASE_URL+'/','User-Agent':EMBED_UA}});
    return extractSourceUrls(html).map(function(value){return {url:value,headers:{'Referer':BASE_URL+'/','User-Agent':EMBED_UA},name:'Nova'};});
  } catch(_){return [];}
}
async function extractMoon(url,server) {
  var uri=new URL(url),host=uri.host,videoId=uri.pathname.split('/').filter(Boolean).pop();
  if(!videoId)return [];
  var details;
  try{details=await fetchJson('https://'+host+'/api/videos/'+encodeURIComponent(videoId)+'/embed/details',{headers:{'Referer':BASE_URL+'/','Origin':BASE_URL,'Accept':'application/json','User-Agent':EMBED_UA}});}catch(_){details={};}
  var embedFrameUrl=details.embed_frame_url||url,embedHost=new URL(embedFrameUrl).host;
  var viewerId=encodeHex(crypto.getRandomValues(new Uint8Array(16)));
  var deviceId=encodeHex(crypto.getRandomValues(new Uint8Array(16)));
  var now=Math.floor(Date.now()/1000);
  var fingerprint=JSON.stringify({viewer_id:viewerId,device_id:deviceId,confidence:0.93,iat:now,exp:now+600});
  var b64=btoa(fingerprint).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
  var token=b64+'.AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';
  var payload=JSON.stringify({fingerprint:{token:token,viewer_id:viewerId,device_id:deviceId,confidence:0.93}});
  var playback={};
  try{
    playback=await fetchJson('https://'+embedHost+'/api/videos/'+encodeURIComponent(videoId)+'/embed/playback',{
      method:'POST',
      headers:{'Referer':embedFrameUrl,'Origin':'https://'+embedHost,'Accept':'application/json','Content-Type':'application/json',
        'X-Embed-Origin':'animenosub.to','X-Embed-Parent':'https://'+host+'/e/'+videoId,'X-Embed-Referer':BASE_URL+'/'},
      body:payload
    });
  }catch(_){}
  var source=playback.sources&&playback.sources[0],media=source&&(source.url||source.file),subs=[];
  function addSubs(data){
    var tracks=data&& (data.subtitles||data.tracks||data.captions)||[];
    tracks.forEach(function(item){
      var file=item.file||item.src;if(!file)return;
      var full=absoluteUrl('https://'+embedHost+'/',file);
      if(isHttps(full))subs.push({url:full,lang:item.label||item.name||item.kind||item.language||'Subtitle',format:/\.srt(?:[?#]|$)/i.test(full)?'srt':'vtt'});
    });
  }
  addSubs(playback);
  if(!media && playback.playback){
    try{
      var inner=JSON.parse(await decryptAesGcm(playback.playback.key_parts,playback.playback.iv,playback.playback.payload));
      source=inner.sources&&inner.sources[0];media=source&&(source.url||source.file);addSubs(inner);
    }catch(_){}
  }
  if(!isHttps(absoluteUrl(embedFrameUrl,media))){
    try{
      var html=await fetchText(embedFrameUrl,{headers:{'Referer':BASE_URL+'/','User-Agent':EMBED_UA}});
      media=extractSourceUrls(html).filter(function(value){return /\.m3u8/i.test(value);})[0]||'';
    }catch(_){}
  }
  media=absoluteUrl(embedFrameUrl,media);
  if(!isHttps(media))return [];
  return [{url:media,headers:{'Referer':'https://'+embedHost+'/','Origin':'https://'+embedHost,'User-Agent':EMBED_UA},subtitles:subs,name:'Moon'}];
}
async function extractVidmoly(url,server) {
  var path;
  try{path=new URL(url).pathname;}catch(_){return [];}
  var target='https://vidmoly.biz'+path;
  try{
    var html=await fetchText(target,{headers:{'Origin':'https://vidmoly.biz','Referer':'https://vidmoly.biz/','User-Agent':EMBED_UA}});
    var $=cheerio.load(html),script=$('script').filter(function(){return /sources/.test($(this).text());}).first().text();
    var urls=extractSourcesBlock(script).concat(extractSourceUrls(html));
    var subtitles=extractSubtitles(script+'\n'+html,target);
    return unique(urls).map(function(value){return {url:value,headers:{'Origin':'https://vidmoly.biz','Referer':'https://vidmoly.biz/','User-Agent':EMBED_UA},subtitles:subtitles,name:'VidMoly'};});
  }catch(_){return [];}
}
async function extractStreamWish(url,server) {
  var parsed=new URL(url),path=parsed.pathname.replace(/^\/(?:f|e|d)\//,'').replace(/^\/+|\/+$/g,'');
  if(!path)return [];
  var hosts=unique([parsed.host].concat(STREAMWISH_HOSTS)),out=[];
  for(var i=0;i<hosts.length;i++){
    var target='https://'+hosts[i]+'/'+path;
    try{
      var html=await fetchText(target,{headers:{'Referer':BASE_URL+'/','User-Agent':EMBED_UA}});
      var $=cheerio.load(html),packed=$('script').filter(function(){return /eval\s*\(function\s*\(p,a,c,k,e,d\)/.test($(this).text());}).first().text();
      var unpacked=packed?unpackPacked(packed):$('script').map(function(){return $(this).text();}).get().join('\n');
      var urls=extractSourceUrls(html+'\n'+unpacked);
      if(urls.length){
        var subtitles=extractSubtitles(unpacked+'\n'+html,target);
        urls.forEach(function(value){out.push({url:value,headers:{'Referer':target,'User-Agent':EMBED_UA},subtitles:subtitles,name:'StreamWish'});});
        break;
      }
    }catch(_){}
  }
  return out;
}
async function extractVtube(url,server) {
  try{
    var html=await fetchText(url,{headers:{'Referer':BASE_URL+'/','User-Agent':EMBED_UA}});
    var $=cheerio.load(html),scripts=$('script').map(function(){return $(this).text();}).get().join('\n');
    var packed=$('script').filter(function(){return /eval\s*\(function\s*\(p,a,c,k,e,d\)/.test($(this).text());}).first().text();
    var unpacked=packed?unpackPacked(packed):scripts;
    var urls=extractSourcesBlock(unpacked).concat(extractSourceUrls(html+'\n'+unpacked));
    var subtitles=extractSubtitles(unpacked+'\n'+html,url);
    return unique(urls).map(function(value){return {url:value,headers:{'Referer':BASE_URL+'/','User-Agent':EMBED_UA},subtitles:subtitles,name:'Vtube'};});
  }catch(_){return [];}
}
async function extractWolfstream(url,server) {
  try{
    var html=await fetchText(url,{headers:{'Referer':BASE_URL+'/','User-Agent':EMBED_UA}});
    var $=cheerio.load(html),script=$('script').filter(function(){return /sources/.test($(this).text());}).first().text();
    var urls=extractSourcesBlock(script);
    var subtitles=extractSubtitles(script+'\n'+html,url);
    return urls.map(function(value){return {url:value,headers:{'Referer':url,'User-Agent':EMBED_UA},subtitles:subtitles,name:'WolfStream'};});
  }catch(_){return [];}
}
async function extractDirect(url,server) {
  try{
    var html=await fetchText(url,{headers:{'Referer':BASE_URL+'/','User-Agent':EMBED_UA}});
    var urls=extractSourceUrls(html),subtitles=extractSubtitles(html,url);
    return urls.map(function(value){return {url:value,headers:{'Referer':url,'User-Agent':EMBED_UA},subtitles:subtitles,name:'Direct'};});
  }catch(_){return [];}
}
async function resolveEmbed(server) {
  var url=server.url,lower=(url+' '+server.server).toLowerCase();
  if(/upn\.one|nova/.test(lower))return extractNova(url,server);
  if(/bysesayeveum|filemoon|fmoon|moonembed|moonplayer|byse/.test(lower))return extractMoon(url,server);
  if(/vidmoly/.test(lower))return extractVidmoly(url,server);
  if(/streamwish|swdyu|niramirus|medixiru/.test(lower))return extractStreamWish(url,server);
  if(/vtbe|vtube/.test(lower))return extractVtube(url,server);
  if(/wolfstream/.test(lower))return extractWolfstream(url,server);
  return extractDirect(url,server);
}
async function getStreams(anilistId,mediaType,season,requestedEpisode,extra) {
  try {
    var ctx=context(extra),id=String(ctx.anilistId||anilistId||'').trim();
    var requestedMode=String(ctx.translationMode||ctx.audioPreference||ctx.preferredAudio||'sub').toLowerCase();
    // Each host invocation is one playback lane. Never return mixed SUB/DUB candidates.
    if(requestedMode!=='sub'&&requestedMode!=='dub')return [];
    var episode=Number(ctx.absoluteEpisode||ctx.episodeNumber||ctx.episode||ctx.seasonEpisode||requestedEpisode);
    if(String(mediaType||ctx.mediaType)!=='anime' || !/^\d+$/.test(id) || !Number.isInteger(episode) || episode<=0)return [];
    var titles=aliasesFrom(ctx);
    if(titles.length<2)titles=unique(titles.concat(await fetchAniListTitles(id)));
    if(!titles.length)return [];
    var anime=await searchAnime(titles);
    if(!anime)return [];
    var pageUrl=BASE_URL+'/anime/'+encodeURIComponent(anime.slug);
    var html=await fetchText(pageUrl);
    var episodeRows=getEpisodeRows(html,pageUrl);
    var matching=episodeRows.filter(function(item){return item.number===episode;});
    if(matching.length!==1)return [];
    var servers=await getEmbedSources(matching[0].url);
    if(!servers.length)return [];
    var cursor=0,groups=[];
    async function worker(){
      while(cursor<servers.length){
        var index=cursor++;
        try{groups[index]=await resolveEmbed(servers[index]);}
        catch(error){console.warn('[Animenosub] '+servers[index].server+' failed: '+(error&&error.message||error));groups[index]=[];}
      }
    }
    var workers=[];
    for(var n=0;n<Math.min(3,servers.length);n++)workers.push(worker());
    await Promise.all(workers);
    var candidates=[];
    groups.forEach(function(sources,index){
      (sources||[]).forEach(function(source){
        var candidate=makeCandidate(ctx,anime,episode,servers[index],source);
        if(candidate&&candidate.animePlaybackMode===requestedMode)candidates.push(candidate);
      });
    });
    // Inspect the exact returned media manifest, not only the embed server label.
    // DUB is returned only when that episode's HLS/DASH manifest explicitly advertises
    // English audio. A direct MP4 with unknown audio inventory cannot create DUB UI.
    var inspected=await Promise.all(candidates.map(function(candidate){
      return verifyCandidateAudioInventory(candidate,requestedMode);
    }));
    var seen=Object.create(null);
    return inspected.filter(function(item){
      if(!item||item.animePlaybackMode!==requestedMode)return false;
      var key=item.url+'|'+item.animePlaybackMode+'|'+JSON.stringify(item.subtitles||[]);
      if(seen[key])return false;seen[key]=1;return true;
    });
  } catch(error) {
    console.warn('[Animenosub] '+(error&&error.message||error));
    return [];
  }
}

module.exports = { getStreams: getStreams };

module.exports.__test={parseHlsAudioLanguageInventory:parseHlsAudioLanguageInventory,parseMpdAudioLanguageInventory:parseMpdAudioLanguageInventory,normalizeAudioLanguage:normalizeAudioLanguage};
