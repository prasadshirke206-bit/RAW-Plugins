/*
 * AnimeXin — RAW QuickJS port of the AnimeStream theme + AnimeXin.kt.
 * The common theme path uses /page/{n}/?s= search, div.listupd cards,
 * div.eplister episodes, and encoded mirror iframe records.
 *
 * Source-specific routes ported here: Vidstreaming AES-CBC, Dailymotion
 * metadata/HLS, YouTube Innertube adaptive MP4, plus shared Dood and OK.ru.
 * GDrivePlayer remains fail-closed because its Kotlin path depends on an
 * unpacker + OpenSSL EVP_BytesToKey decryptor not yet available as a parity-tested
 * standalone QuickJS host capability.
 */
var AX_ID="animexin",AX_BASE="https://animexin.dev";
var AX_UA="Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
function axContext(extra){return Object.assign({},(typeof globalThis!=="undefined"&&globalThis.__CALL_ARGS__)||{},extra||{});}
function axNorm(v){var s=String(v||"").toLowerCase();if(s.normalize)s=s.normalize("NFKC");return s.replace(/[^a-z0-9]+/g," ").trim();}
function axTitles(c,m){var t=m&&m.title||{},v=[t.english,t.romaji,t.native,t.userPreferred].concat(m&&m.synonyms||[],c.title||[],c.titles||[],c.aliases||[],c.synonyms||[]),o=[];v.forEach(function(x){if(x&&typeof x==="object")x=x.english||x.romaji||x.native||x.title||"";x=String(x||"").trim();var n=axNorm(x);if(n&&!o.some(function(y){return axNorm(y)===n;}))o.push(x);});return o.slice(0,24);}
function axHeaders(ref){return {"User-Agent":AX_UA,"Accept":"text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8","Referer":ref||AX_BASE+"/"};}
async function axFetch(url,init){var r=await fetch(url,init||{});if(!r||!r.ok)throw new Error("AnimeXin HTTP "+(r?r.status:"network"));return r;}
async function axJson(url,init){return await(await axFetch(url,init)).json();}
async function axMeta(id,c){var q="query($id:Int){Media(id:$id,type:ANIME){id title{english romaji native userPreferred} synonyms}}",r=await axJson("https://graphql.anilist.co",{method:"POST",headers:{"Content-Type":"application/json","Accept":"application/json"},body:JSON.stringify({query:q,variables:{id:Number(id)}})}),m=r&&r.data&&r.data.Media;if(!m||String(m.id)!==String(id))throw new Error("AniList ID mismatch");return{id:String(m.id),titles:axTitles(c,m)};}
function axHtmlText(s){return String(s||"").replace(/<script\b[\s\S]*?<\/script>/gi," ").replace(/<[^>]*>/g," ").replace(/&amp;/gi,"&").replace(/&quot;/gi,'"').replace(/&#39;|&apos;/gi,"'").replace(/\s+/g," ").trim();}
function axAttr(tag,key){var m=String(tag||"").match(new RegExp("\\b"+key+"\\s*=\\s*(?:\"([^\"]*)\"|'([^']*)'|([^\\s>]+))","i"));return m?(m[1]||m[2]||m[3]||"").replace(/&amp;/gi,"&"):"";}
function axAbs(v,b){try{var u=new URL(String(v||""),b);return u.protocol==="https:"?u.toString():"";}catch(_){return"";}}
async function axFindAnime(meta,c){var map=c.providerMappings&&c.providerMappings.animexin,preferred=map&&(map.url||map.animeUrl||map.detailUrl),items=[],seen={};if(preferred){var p=axAbs(preferred,AX_BASE);if(p&&new URL(p).hostname==="animexin.dev"){items.push(p);seen[p]=1;}}
for(var i=0;i<meta.titles.length&&i<10;i++){var u=AX_BASE+"/page/1/?s="+encodeURIComponent(meta.titles[i]),r=await axFetch(u,{headers:axHeaders(AX_BASE+"/")}),html=await r.text(),cards=html.match(/<article\b[\s\S]*?<\/article>/gi)||[];cards.forEach(function(card){var a=(card.match(/<a\b[^>]*class=["'][^"']*\btip\b[^"']*["'][^>]*>/i)||card.match(/<a\b[^>]*>/i)||[])[0];if(!a)return;var href=axAbs(axAttr(a,"href"),AX_BASE),title=(card.match(/<(?:div|span)\b[^>]*class=["'][^"']*\b(?:tt|ttl)\b[^"']*["'][^>]*>([\s\S]*?)<\/(?:div|span)>/i)||[])[1]||axAttr(a,"title")||a.replace(/<[^>]*>/g," ");if(href&&new URL(href).hostname==="animexin.dev"&&meta.titles.some(function(x){return axNorm(x)===axNorm(axHtmlText(title));})&&!seen[href]){seen[href]=1;items.push(href);}});}
var found=[];for(var j=0;j<items.length&&j<8;j++){var r2=await axFetch(items[j],{headers:axHeaders(AX_BASE+"/")}),doc=await r2.text(),title=(doc.match(/<h1\b[^>]*class=["'][^"']*entry-title[^"']*["'][^>]*>([\s\S]*?)<\/h1>/i)||[])[1]||"";if(title&&meta.titles.some(function(x){return axNorm(x)===axNorm(axHtmlText(title));}))found.push({url:items[j],html:doc});}return found.length===1?found[0]:null;}
function axEpisodeRows(html){var list=(String(html||"").match(/<div\b[^>]*class=["'][^"']*\beplister\b[^"']*["'][^>]*>[\s\S]*?<\/div>/i)||[])[0]||String(html||""),rows=list.match(/<li\b[\s\S]*?<\/li>/gi)||[],out=[];rows.forEach(function(row){var a=(row.match(/<a\b[^>]*>/i)||[])[0];if(!a)return;var num=(row.match(/<[^>]*class=["'][^"']*\bepl-num\b[^"']*["'][^>]*>([\s\S]*?)<\/[^>]+>/i)||[])[1]||"",n=parseFloat(axHtmlText(num));if(!Number.isFinite(n))return;out.push({url:axAbs(axAttr(a,"href"),AX_BASE),number:n,name:axHtmlText(num)});});return out;}
async function axResolveIframe(value,detailUrl){
 var raw=String(value||""),u="";
 if(/^https?:\/\//i.test(raw)){u=axAbs(raw,detailUrl);}
 else if(/^[A-Za-z0-9+/_=-]+$/.test(raw)){
  try{
   var decoded=atob(raw),iframeTag=(decoded.match(/<iframe\b[^>]*>/i)||[])[0],metaTag=(decoded.match(/<meta\b[^>]*itemprop=["']embedUrl["'][^>]*>/i)||[])[0];
   if(iframeTag)u=axAbs(axAttr(iframeTag,"src"),detailUrl);
   else if(metaTag)u=axAbs(axAttr(metaTag,"content"),detailUrl);
  }catch(_){}
 }
 if(!u)return "";
 if(!/\.(?:m3u8|mp4|mkv)(?:$|[?#])/i.test(u)){
  try{
   var html=await(await axFetch(u,{headers:axHeaders(detailUrl)})).text(),iframe=(html.match(/<iframe\b[^>]*>/i)||[])[0],meta=(html.match(/<meta\b[^>]*itemprop=["']embedUrl["'][^>]*>/i)||[])[0];
   u=iframe?axAbs(axAttr(iframe,"src"),u):meta?axAbs(axAttr(meta,"content"),u):"";
  }catch(_){return "";}
 }
 return u;
}
function axCandidate(url,name,quality,type,id,ep,headers,subs,lang){if(!/^https:\/\//i.test(String(url||"")))return null;return{name:name,title:name,url:url,quality:quality||"Auto",type:type||"mp4",provider:AX_ID,language:lang||"multi",headers:headers||{},subtitles:subs||[],anilistId:String(id),episodeNumber:Number(ep)};}
function axQuality(height){var n=Number(height||0);return n>=2160?"2160p":n>=1440?"1440p":n>=1080?"1080p":n>=720?"720p":n>=480?"480p":n>=360?"360p":n>=240?"240p":n>=144?"144p":"Auto";}
function axVariants(body,url,id,ep,prefix,headers,subs){var lines=String(body||"").split(/\r?\n/),out=[];for(var i=0;i<lines.length;i++){var line=lines[i].trim();if(line.indexOf("#EXT-X-STREAM-INF:")!==0)continue;var h=(line.match(/RESOLUTION=\d+x(\d+)/i)||[])[1],next="";for(var j=i+1;j<lines.length;j++){var x=lines[j].trim();if(x&&x.charAt(0)!=="#"){next=x;break;}}var abs=next?axAbs(next,url):"";if(!abs)continue;var q=axQuality(h),item=axCandidate(abs,prefix+q,q,"m3u8",id,ep,headers,subs);if(item)out.push(item);}return out;}
function axBase64Bytes(v){var raw=atob(String(v||"").replace(/\s/g,"")),b=new Uint8Array(raw.length);for(var i=0;i<raw.length;i++)b[i]=raw.charCodeAt(i);return b;}
function axBase64(v){var s="";for(var i=0;i<v.length;i++)s+=String.fromCharCode(v[i]);return btoa(s);}
async function axAesCbc(value,keyBytes,ivBytes,mode){if(typeof crypto==="undefined"||!crypto.subtle)throw new Error("QuickJS AES-CBC unavailable");var key=await crypto.subtle.importKey("raw",keyBytes,{name:"AES-CBC"},false,[mode]);var bytes=mode==="encrypt"?new TextEncoder().encode(value):axBase64Bytes(value);var out=mode==="encrypt"?await crypto.subtle.encrypt({name:"AES-CBC",iv:ivBytes},key,bytes):await crypto.subtle.decrypt({name:"AES-CBC",iv:ivBytes},key,bytes);return mode==="encrypt"?axBase64(new Uint8Array(out)):new TextDecoder().decode(out);}
async function axVidstream(url,prefix,id,ep){var page=await axFetch(url,{headers:axHeaders(AX_BASE+"/")}),html=await page.text(),wrapper=(html.match(/<div\b[^>]*class=["'][^"']*\bwrapper\b[^"']*["'][^>]*>/i)||[])[0],body=(html.match(/<body\b[^>]*class=["'][^"']*["'][^>]*>/i)||[])[0],video=(html.match(/<div\b[^>]*class=["'][^"']*\bvideocontent\b[^"']*["'][^>]*>/i)||[])[0],data=(html.match(/<script\b[^>]*data-value=["'][^"']*["'][^>]*>/i)||[])[0];if(!wrapper||!body||!video||!data)return[];var ivText=(axAttr(wrapper,"class").match(/container-(\d+)/)||[])[1]||"",keyText=(axAttr(body,"class").match(/container-(\d+)/)||[])[1]||"",decText=(axAttr(video,"class").match(/videocontent-(\d+)/)||[])[1]||"",iv=new TextEncoder().encode(ivText),key=new TextEncoder().encode(keyText),decryptKey=new TextEncoder().encode(decText);if(![16,24,32].includes(key.length)||iv.length!==16||![16,24,32].includes(decryptKey.length))return[];var scriptValue=axAttr(data,"data-value"),params=await axAesCbc(scriptValue, key,iv,"decrypt");params=params.substringAfter?params.substringAfter("&"):params.slice(params.indexOf("&")+1);var idParam=new URL(url).searchParams.get("id");if(!idParam)return[];var encId=await axAesCbc(idParam,key,iv,"encrypt"),host=new URL(url).origin,api=host+"/encrypt-ajax.php?id="+encodeURIComponent(encId)+"&"+params+"&alias="+encodeURIComponent(idParam),raw=await axJson(api,{headers:{"X-Requested-With":"XMLHttpRequest","Referer":url,"User-Agent":AX_UA}});if(!raw||typeof raw.data!=="string")return[];var payload=JSON.parse(await axAesCbc(raw.data,decryptKey,iv,"decrypt")),sources=payload&&payload.source;if(!Array.isArray(sources))return[];var suffix=new URL(url).searchParams.has("token")?" (Vid-mp4 - Gogostream)":" (Vid-mp4 - Vidstreaming)",out=[],autos=[];if(sources.length===1&&String(sources[0].type).toLowerCase()==="hls"){var file=sources[0].file,r=await axFetch(file,{headers:{"Referer":url}}),variants=axVariants(await r.text(),file,id,ep,prefix+suffix,{"Referer":url},[]);return variants;}sources.forEach(function(s){var file=String(s.file||""),label=String(s.label||"Auto").toLowerCase().replace(/\s/g,""),abs=axAbs(file,url),q=axQuality(label.match(/\d+/)?Number(label.match(/\d+/)[0]):0),item=axCandidate(abs,prefix+label+suffix,q,/\.m3u8(?:$|[?#])/i.test(abs)?"m3u8":"mp4",id,ep,{"Referer":url},[]);if(!item)return;if(label==="auto")autos.push(item);else out.push(item);});out.sort(function(a,b){return Number(b.quality.replace("p",""))-Number(a.quality.replace("p",""));});return out.concat(autos);}
async function axDailymotion(url,prefix,id,ep){var page=await axFetch(url,{headers:{"Accept":"*/*","Referer":"https://www.dailymotion.com/","Origin":"https://www.dailymotion.com"}}),html=await page.text(),ts=(html.match(/"ts"\s*:\s*(\d+)/)||[])[1]||"",v1=(html.match(/"v1st"\s*:\s*"([^"]+)"/)||[])[1]||"";if(!ts||!v1)return[];var u=new URL(url),video=u.searchParams.get("video")||u.pathname.split("/").filter(Boolean).pop(),metaUrl="https://www.dailymotion.com/player/metadata/video/"+encodeURIComponent(video)+"?locale=en-US&dmV1st="+encodeURIComponent(v1)+"&dmTs="+encodeURIComponent(ts)+"&is_native_app=0",data=await axJson(metaUrl,{headers:{"Referer":"https://www.dailymotion.com/","User-Agent":AX_UA}});if(!data||!data.qualities||data.error)return[];var master=data.qualities.auto&&data.qualities.auto[0]&&data.qualities.auto[0].url;if(!master)return[];var subs=((data.subtitles&&data.subtitles.data)||[]).map(function(s){return s&&s.urls&&s.urls[0]?{url:s.urls[0],lang:s.label||"Subtitle"}:null;}).filter(Boolean),r=await axFetch(master,{headers:{"Referer":"https://www.dailymotion.com/","Cookie":"ts="+ts+"; v1st="+v1}}),body=await r.text(),out=axVariants(body,master,id,ep,prefix,{"Referer":"https://www.dailymotion.com/"},subs);return out.length?out:[];}
async function axYouTube(url,prefix,id,ep){
 var videoId=String(url).split("/embed/")[1];
 if(!videoId)return[];
 videoId=videoId.split(/[?#]/)[0];
 var watch="https://www.youtube.com/watch?v="+encodeURIComponent(videoId);
 var page=await axFetch(watch,{headers:axHeaders("https://www.youtube.com/")});
 var html=await page.text();
 var cfg=(html.match(/<script[^>]*>\s*window\.ytcfg=window\.ytcfg[\s\S]*?<\/script>/i)||[])[0]||html;
 var api=(cfg.match(/innertubeApiKey["']?\s*:\s*["']([^"']+)/)||cfg.match(/innertubeApiKey\\":\\"([^\\"]+)/)||[])[1];
 var client=(cfg.match(/INNERTUBE_CONTEXT_CLIENT_NAME["']?\s*:\s*(\d+)/)||[])[1]||"5";
 if(!api)return[];
 var headers={
  "Accept":"application/json",
  "Origin":"https://www.youtube.com",
  "User-Agent":"com.google.ios.youtube/17.33.2 (iPhone14,3; U; CPU iOS 15_6 like Mac OS X)",
  "X-Youtube-Client-Name":client,
  "X-Youtube-Client-Version":"17.33.2",
  "Content-Type":"application/json"
 };
 var payload={
  context:{client:{
   clientName:"IOS",clientVersion:"17.33.2",deviceModel:"iPhone14,3",
   userAgent:headers["User-Agent"],hl:"en",timeZone:"UTC",utcOffsetMinutes:0
  }},
  videoId:videoId,
  playbackContext:{contentPlaybackContext:{html5Preference:"HTML5_PREF_WANTS"}},
  contentCheckOk:true,racyCheckOk:true
 };
 var data=await axJson("https://www.youtube.com/youtubei/v1/player?key="+encodeURIComponent(api)+"&prettyPrint=false",{
  method:"POST",headers:headers,body:JSON.stringify(payload)
 });
 var formats=data&&data.streamingData&&data.streamingData.adaptiveFormats||[];
 var subs=((data&&data.captions&&data.captions.playerCaptionsTracklistRenderer&&data.captions.playerCaptionsTracklistRenderer.captionTracks)||[]).map(function(track){
  var label=track.name&&track.name.runs&&track.name.runs[0]&&track.name.runs[0].text;
  return track.baseUrl?{url:track.baseUrl,lang:label||"Subtitle"}:null;
 }).filter(Boolean);
 var output=[];
 formats.forEach(function(format){
  if(String(format.mimeType||"").indexOf("video/mp4")!==0||!/^https:\/\//.test(String(format.url||"")))return;
  var codec=(String(format.mimeType).match(/codecs="([^"]+)"/)||[])[1]||"mp4";
  var quality=axQuality(String(format.qualityLabel||"").replace("p",""));
  var label=prefix+String(format.qualityLabel||"Auto")+" ("+codec+")";
  var candidate=axCandidate(format.url,label,quality,"mp4",id,ep,{Referer:watch},subs);
  if(candidate)output.push(candidate);
 });
 return output;
}
async function axResolveHost(url,name,id,ep,c){var prefix=name+" - ";if(/vidstreaming/i.test(url))return await axVidstream(url,prefix,id,ep);if(/dailymotion/i.test(url))return await axDailymotion(url,prefix,id,ep);if(/youtube\.com/i.test(url))return await axYouTube(url,prefix,id,ep);var shared=typeof globalThis!=="undefined"&&globalThis.RAWAnimeExtractors;if(shared&&/ok\.ru/i.test(url))return await shared.okru(url,{provider:AX_ID,anilistId:id,episodeNumber:ep,labelPrefix:prefix,pageHeaders:{"Referer":AX_BASE+"/"}});if(shared&&(/dood/i.test(url)||/dood/i.test(name)))return await shared.dood(url,{provider:AX_ID,anilistId:id,episodeNumber:ep,labelPrefix:prefix});if(/gdriveplayer/i.test(url))return[];return[];}
async function getStreams(anilistId,mediaType,season,episode,extra){try{var c=axContext(extra),id=String(anilistId||c.anilistId||""),ep=Number(episode||c.episodeNumber||0);if(mediaType!=="anime"||!/^[1-9]\d*$/.test(id)||!Number.isFinite(ep)||ep<=0)return[];var meta=await axMeta(id,c),selected=await axFindAnime(meta,c);if(!selected)return[];var episodes=axEpisodeRows(selected.html),matches=episodes.filter(function(x){return Math.abs(x.number-ep)<0.0001;});if(matches.length!==1)return[];var page=await axFetch(matches[0].url,{headers:axHeaders(selected.url)}),html=await page.text(),opts=html.match(/<option\b[^>]*data-index[^>]*>/gi)||[],anchors=html.match(/<a\b[^>]*data-em[^>]*>/gi)||[],mirrors=[];opts.forEach(function(tag){var value=axAttr(tag,"value");if(value)mirrors.push({value:value,name:axHtmlText(tag.replace(/<[^>]*>/g,""))});});anchors.forEach(function(tag){var value=axAttr(tag,"data-em");if(value)mirrors.push({value:value,name:axHtmlText(tag.replace(/<[^>]*>/g,""))});});var out=[],seen={};for(var i=0;i<mirrors.length;i++){var embed=await axResolveIframe(mirrors[i].value,matches[0].url);if(!embed)continue;var res=await axResolveHost(embed,mirrors[i].name||"Server",id,ep,c);res.forEach(function(item){var key=item.url;if(!seen[key]){seen[key]=1;out.push(item);}});}var pref=String(c.preferredQuality||c.qualityPreference||"1080p");out.sort(function(a,b){return Number(b.quality===pref)-Number(a.quality===pref);});return out;}catch(e){console.log("[AnimeXin] "+String(e&&e.message||e));return[];}}
if(typeof globalThis!=="undefined")globalThis.getStreams=getStreams;
if(typeof module!=="undefined"&&module.exports)module.exports={getStreams:getStreams,__test:{normalize:axNorm,episodeRows:axEpisodeRows,quality:axQuality}};

/* BEGIN RAW SHARED EXTRACTORS — GENERATED; DO NOT EDIT */
/* RAW shared anime hoster extractors.
 * Source of truth for standalone provider bundles. Keep this runtime-neutral:
 * only fetch, URL, timers, and standard JS primitives are used.
 */
(function (root) {
  "use strict";

  var VM_BASE = "https://vidmoly.biz";

  function validRequest(options) {
    var id = String(options && options.anilistId || "");
    var episode = Number(options && options.episodeNumber || 0);
    return /^[1-9]\d*$/.test(id) && Number.isFinite(episode) && episode > 0;
  }

  function absolute(url, base) {
    try { return new URL(String(url || ""), base).toString(); }
    catch (_) { return ""; }
  }

  function candidate(options, url, label, quality, type, headers, subtitles) {
    if (!validRequest(options) || !url || !/^https:\/\//i.test(url)) return null;
    return {
      name: label,
      title: label,
      url: url,
      quality: quality || "Auto",
      type: type || "mp4",
      provider: String(options.provider || ""),
      language: String(options.language || "multi"),
      headers: headers || {},
      subtitles: subtitles || [],
      anilistId: String(options.anilistId),
      episodeNumber: Number(options.episodeNumber)
    };
  }

  async function request(url, headers, timeoutMs, init) {
    var timer;
    var requestOptions = Object.assign({}, init || {});
    requestOptions.headers = Object.assign({}, (init && init.headers) || {}, headers || {});
    var response = await Promise.race([
      fetch(url, requestOptions),
      new Promise(function (_, reject) {
        timer = setTimeout(function () { reject(new Error("extractor request timeout")); }, timeoutMs || 10000);
      })
    ]).finally(function () { clearTimeout(timer); });
    if (!response || !response.ok) throw new Error("extractor HTTP " + (response ? response.status : "network"));
    return response;
  }

  function decodeTitle(html) {
    var raw = (String(html || "").match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [,""])[1];
    return raw.replace(/<[^>]+>/g, " ").replace(/&amp;/gi, "&").replace(/&quot;/gi, '"').replace(/&#39;|&apos;/gi, "'").replace(/\s+/g, " ").trim();
  }

  function randomToken(length) {
    var alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
    var value = "";
    for (var i = 0; i < (length || 10); i++) value += alphabet.charAt(Math.floor(Math.random() * alphabet.length));
    return value;
  }

  async function dood(url, options) {
    options = options || {};
    if (!validRequest(options) || !/^https?:\/\//i.test(String(url || ""))) return [];
    try {
      var pageResponse = await request(url, options.pageHeaders || {}, 10000);
      var pageUrl = pageResponse.url || url;
      var html = await pageResponse.text();
      if (html.indexOf("'/pass_md5/") < 0 && html.indexOf('"/pass_md5/') < 0) return [];

      var passPath = (html.match(/\/pass_md5\/[^'"\s<>]+/i) || [])[0];
      if (!passPath) return [];
      var pageOrigin = new URL(pageUrl).origin;
      var passUrl = pageOrigin + passPath;
      var token = passUrl.substring(passUrl.lastIndexOf("/") + 1);
      var passResponse = await request(passUrl, { Referer: pageUrl }, 10000);
      var start = String(await passResponse.text() || "").trim();
      if (!/^https:\/\//i.test(start)) return [];

      var expiry = Date.now();
      var videoUrl = start + randomToken(10) + "?token=" + token + "&expiry=" + expiry;
      if (!/^https:\/\//i.test(videoUrl)) return [];

      var quality = (decodeTitle(html).match(/\b\d{3,4}p\b/i) || [])[0] || "";
      var serverLabel = "Doodstream" + (quality ? " " + quality : " mirror");
      var label = options.labelPrefix ? String(options.labelPrefix) + " - " + serverLabel : serverLabel;
      var headers = { "User-Agent": "Aniyomi", "Referer": pageOrigin + "/" };
      var item = candidate(options, videoUrl, label, quality || "Auto", "mp4", headers, options.subtitles || []);
      return item ? [item] : [];
    } catch (error) {
      if (options.log) options.log("[Dood] " + String(error && error.message || error));
      return [];
    }
  }

  async function streamtape(url, options) {
    options = options || {};
    if (!validRequest(options) || !/^https?:\/\//i.test(String(url || ""))) return [];
    try {
      var input = new URL(url);
      var pathParts = input.pathname.split("/").filter(Boolean);
      var id = pathParts.length > 1 ? pathParts[1] : "";
      if (!id) return [];

      // Matches the Kotlin StreamTapeExtractor's canonical /e/{id} URL.
      var embedUrl = "https://streamtape.com/e/" + encodeURIComponent(id);
      var response = await request(embedUrl, options.pageHeaders || {}, 10000);
      var html = await response.text();
      var marker = "document.getElementById('robotlink')";
      var scriptAt = html.indexOf(marker);
      if (scriptAt < 0) return [];
      var scriptEnd = html.indexOf("</script>", scriptAt);
      var script = html.slice(scriptAt, scriptEnd < 0 ? html.length : scriptEnd);
      var assignment = marker + ".innerHTML = '";
      var assignAt = script.indexOf(assignment);
      if (assignAt < 0) return [];
      var afterStart = script.slice(assignAt + assignment.length);
      var first = afterStart.split("'")[0];
      var suffixMarker = "+ ('xcd";
      var suffixAt = script.indexOf(suffixMarker, assignAt);
      if (suffixAt < 0) return [];
      var suffix = script.slice(suffixAt + suffixMarker.length).split("'")[0];
      var videoUrl = "https:" + first + suffix;
      if (!/^https:\/\//i.test(videoUrl)) return [];

      var label = String(options.labelPrefix || "Streamtape");
      var item = candidate(options, videoUrl, label, "Auto", "mp4", options.videoHeaders || {}, options.subtitles || []);
      return item ? [item] : [];
    } catch (error) {
      if (options.log) options.log("[StreamTape] " + String(error && error.message || error));
      return [];
    }
  }

  function parseAttributes(line) {
    var attrs = {};
    var re = /([A-Z0-9-]+)=("(?:[^"]*)"|[^,]*)/gi;
    var match;
    while ((match = re.exec(line)) !== null) {
      attrs[match[1].toUpperCase()] = match[2].replace(/^"|"$/g, "");
    }
    return attrs;
  }

  function quality(height) {
    var value = Number(height || 0);
    if (value >= 2160) return "2160p";
    if (value >= 1440) return "1440p";
    if (value >= 1080) return "1080p";
    if (value >= 720) return "720p";
    if (value >= 480) return "480p";
    if (value >= 360) return "360p";
    if (value >= 240) return "240p";
    if (value >= 144) return "144p";
    return "Auto";
  }

  async function hlsCandidates(masterUrl, options, labelPrefix, headers, externalSubtitles) {
    var response = await request(masterUrl, headers, 10000);
    var body = await response.text();
    if (body.indexOf("#EXTM3U") < 0) return [];

    var subtitles = (externalSubtitles || []).slice();
    var lines = body.split(/\r?\n/);
    var hasAudioGroup = false;
    for (var i = 0; i < lines.length; i++) {
      var trimmed = lines[i].trim();
      if (/^#EXT-X-MEDIA:/i.test(trimmed)) {
        var attrs = parseAttributes(trimmed);
        if (String(attrs.TYPE || "").toUpperCase() === "AUDIO") hasAudioGroup = true;
        if (String(attrs.TYPE || "").toUpperCase() === "SUBTITLES" && attrs.URI) {
          var subUrl = absolute(attrs.URI, masterUrl);
          if (subUrl && /^https:\/\//i.test(subUrl) && !subtitles.some(function (s) { return s.url === subUrl; })) {
            subtitles.push({ url: subUrl, lang: attrs.LANGUAGE || attrs.NAME || "Subtitle" });
          }
        }
      }
    }

    var out = [];
    if (!hasAudioGroup) {
      for (var j = 0; j < lines.length; j++) {
        if (lines[j].indexOf("#EXT-X-STREAM-INF:") !== 0) continue;
        var height = (lines[j].match(/RESOLUTION=\d+x(\d+)/i) || [,""])[1];
        var child = "";
        for (var k = j + 1; k < lines.length; k++) {
          var next = lines[k].trim();
          if (next && next.charAt(0) !== "#") { child = next; break; }
        }
        if (!child) continue;
        var variantUrl = absolute(child, masterUrl);
        var q = quality(height);
        var label = labelPrefix ? labelPrefix + " " + q : "VidMoly - " + q;
        var item = candidate(options, variantUrl, label, q, "m3u8", headers, subtitles);
        if (item) out.push(item);
      }
    }

    // When the master declares separate audio groups, keep the master URL intact.
    // Stripping variants would sever the AUDIO group mapping used by the Kotlin player.
    if (!out.length) {
      var masterLabel = labelPrefix ? labelPrefix + " Auto" : "VidMoly - Auto";
      var master = candidate(options, masterUrl, masterLabel, "Auto", "m3u8", headers, subtitles);
      if (master) out.push(master);
    }
    return out;
  }

  async function vidmoly(url, options) {
    options = options || {};
    if (!validRequest(options) || !/^https?:\/\//i.test(String(url || ""))) return [];
    try {
      var input = new URL(url);
      var fixedUrl;
      if (String(url).toLowerCase().indexOf(VM_BASE) === 0) {
        fixedUrl = url;
      } else {
        fixedUrl = VM_BASE + "/" + input.pathname.replace(/^\/+/, "") + input.search;
      }
      var headers = { Origin: VM_BASE, Referer: VM_BASE + "/" };
      var pageResponse = await request(fixedUrl, headers, 10000);
      var html = await pageResponse.text();
      var scripts = html.match(/<script\b[^>]*>[\s\S]*?<\/script>/gi) || [html];
      var found = [];
      for (var i = 0; i < scripts.length; i++) {
        if (!/sources/i.test(scripts[i])) continue;
        var block = (scripts[i].match(/sources\s*:\s*(.+?]),/is) || [,""])[1];
        if (!block) continue;
        var fileRe = /file\s*:\s*["'](.+?)["']/gi;
        var match;
        while ((match = fileRe.exec(block)) !== null) {
          var playlist = absolute(match[1], fixedUrl);
          if (/^https:\/\//i.test(playlist) && !found.includes(playlist)) found.push(playlist);
        }
      }

      var out = [];
      for (var j = 0; j < found.length; j++) {
        var prefix = String(options.labelPrefix || "");
        out = out.concat(await hlsCandidates(found[j], options, prefix, headers, options.subtitles || []));
      }
      return out;
    } catch (error) {
      if (options.log) options.log("[VidMoly] " + String(error && error.message || error));
      return [];
    }
  }


  function utf8Bytes(value) {
    var text = String(value == null ? "" : value);
    if (typeof TextEncoder !== "undefined") return new TextEncoder().encode(text);
    var encoded = unescape(encodeURIComponent(text));
    var out = new Uint8Array(encoded.length);
    for (var i = 0; i < encoded.length; i++) out[i] = encoded.charCodeAt(i) & 255;
    return out;
  }

  function bytesToLatin1(bytes) {
    var out = "";
    for (var i = 0; i < bytes.length; i++) out += String.fromCharCode(bytes[i] & 255);
    return out;
  }

  function bytesToUtf8(bytes) {
    if (typeof TextDecoder !== "undefined") {
      try { return new TextDecoder("utf-8").decode(bytes); } catch (_) {}
    }
    var binary = bytesToLatin1(bytes);
    try {
      return decodeURIComponent(binary.split("").map(function (ch) {
        return "%" + ("0" + ch.charCodeAt(0).toString(16)).slice(-2);
      }).join(""));
    } catch (_) {
      return binary;
    }
  }

  function decodeBase64Bytes(value) {
    var input = String(value || "").replace(/\s+/g, "").replace(/-/g, "+").replace(/_/g, "/");
    while (input.length % 4) input += "=";
    if (typeof atob === "function") {
      var binary = atob(input);
      var bytes = new Uint8Array(binary.length);
      for (var i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i) & 255;
      return bytes;
    }
    var alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    var result = [];
    var buffer = 0;
    var bits = 0;
    for (var j = 0; j < input.length; j++) {
      var ch = input.charAt(j);
      if (ch === "=") break;
      var valueAt = alphabet.indexOf(ch);
      if (valueAt < 0) continue;
      buffer = (buffer << 6) | valueAt;
      bits += 6;
      if (bits >= 8) {
        bits -= 8;
        result.push((buffer >> bits) & 255);
      }
    }
    return new Uint8Array(result);
  }

  function encodeBase64NoPadding(bytes) {
    var binary = bytesToLatin1(bytes);
    var encoded;
    if (typeof btoa === "function") encoded = btoa(binary);
    else {
      var alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
      encoded = "";
      for (var i = 0; i < bytes.length; i += 3) {
        var a = bytes[i] & 255;
        var hasB = i + 1 < bytes.length;
        var hasC = i + 2 < bytes.length;
        var b = hasB ? bytes[i + 1] & 255 : 0;
        var c = hasC ? bytes[i + 2] & 255 : 0;
        encoded += alphabet.charAt(a >> 2);
        encoded += alphabet.charAt(((a & 3) << 4) | (b >> 4));
        encoded += hasB ? alphabet.charAt(((b & 15) << 2) | (c >> 6)) : "=";
        encoded += hasC ? alphabet.charAt(c & 63) : "=";
      }
    }
    return encoded.replace(/=+$/g, "");
  }

  function md5Bytes(input) {
    var data = Array.prototype.slice.call(input);
    var bitLength = input.length * 8;
    data.push(128);
    while (data.length % 64 !== 56) data.push(0);
    var low = bitLength >>> 0;
    var high = Math.floor(bitLength / 4294967296) >>> 0;
    for (var n = 0; n < 4; n++) data.push((low >>> (n * 8)) & 255);
    for (var m = 0; m < 4; m++) data.push((high >>> (m * 8)) & 255);

    var shifts = [
      7,12,17,22,7,12,17,22,7,12,17,22,7,12,17,22,
      5,9,14,20,5,9,14,20,5,9,14,20,5,9,14,20,
      4,11,16,23,4,11,16,23,4,11,16,23,4,11,16,23,
      6,10,15,21,6,10,15,21,6,10,15,21,6,10,15,21
    ];
    var constants = [];
    for (var c = 0; c < 64; c++) constants[c] = Math.floor(Math.abs(Math.sin(c + 1)) * 4294967296) >>> 0;

    var a0 = 0x67452301;
    var b0 = 0xefcdab89;
    var c0 = 0x98badcfe;
    var d0 = 0x10325476;

    for (var offset = 0; offset < data.length; offset += 64) {
      var words = new Uint32Array(16);
      for (var w = 0; w < 16; w++) {
        var p = offset + w * 4;
        words[w] = (data[p] | (data[p + 1] << 8) | (data[p + 2] << 16) | (data[p + 3] << 24)) >>> 0;
      }
      var a = a0, b = b0, c2 = c0, d = d0;
      for (var i = 0; i < 64; i++) {
        var f, g;
        if (i < 16) {
          f = (b & c2) | (~b & d);
          g = i;
        } else if (i < 32) {
          f = (d & b) | (~d & c2);
          g = (5 * i + 1) % 16;
        } else if (i < 48) {
          f = b ^ c2 ^ d;
          g = (3 * i + 5) % 16;
        } else {
          f = c2 ^ (b | ~d);
          g = (7 * i) % 16;
        }
        var sum = (a + f + constants[i] + words[g]) >>> 0;
        var shift = shifts[i];
        var rotated = ((sum << shift) | (sum >>> (32 - shift))) >>> 0;
        var previousD = d;
        d = c2;
        c2 = b;
        b = (b + rotated) >>> 0;
        a = previousD;
      }
      a0 = (a0 + a) >>> 0;
      b0 = (b0 + b) >>> 0;
      c0 = (c0 + c2) >>> 0;
      d0 = (d0 + d) >>> 0;
    }

    var digest = new Uint8Array(16);
    var state = [a0, b0, c0, d0];
    for (var s = 0; s < 4; s++) {
      for (var j2 = 0; j2 < 4; j2++) digest[s * 4 + j2] = (state[s] >>> (j2 * 8)) & 255;
    }
    return digest;
  }

  function abyssKey(seed) {
    var cleaned = String(seed);
    var firstDot = cleaned.indexOf(".");
    if (firstDot !== -1) cleaned = cleaned.substring(0, firstDot) + cleaned.substring(firstDot + 1);
    cleaned = cleaned.replace(/:/g, "").replace(/-/g, "");
    var allDigits = cleaned.length > 0 && /^[0-9]+$/.test(cleaned);
    var source;
    if (allDigits) {
      source = new Uint8Array(String(seed).length);
      for (var i = 0; i < String(seed).length; i++) {
        var ch = String(seed).charAt(i);
        source[i] = /^[0-9]$/.test(ch) ? Number(ch) : String(seed).charCodeAt(i) & 255;
      }
    } else {
      source = utf8Bytes(seed);
    }
    var hash = md5Bytes(source);
    var hex = "";
    for (var j = 0; j < hash.length; j++) hex += ("0" + hash[j].toString(16)).slice(-2);
    return utf8Bytes(hex);
  }

  async function abyssAesCtrTransform(dataBytes, keySeed) {
    try {
      if (!root.crypto || !root.crypto.subtle) return null;
      var keyBytes = abyssKey(keySeed);
      var iv = keyBytes.slice(0, 16);
      var key = await root.crypto.subtle.importKey("raw", keyBytes, { name: "AES-CTR" }, false, ["decrypt"]);
      var plain = await root.crypto.subtle.decrypt(
        { name: "AES-CTR", counter: iv, length: 128 },
        key,
        dataBytes
      );
      return new Uint8Array(plain);
    } catch (_) {
      return null;
    }
  }

  function decodeEscapedBinary(escaped) {
    var out = "";
    var i = 0;
    var map = { n: "\n", r: "\r", t: "\t", b: "\b", f: "\f", "\\": "\\", "\"": "\"", "/": "/" };
    while (i < escaped.length) {
      var ch = escaped.charAt(i);
      if (ch === "\\" && i + 1 < escaped.length) {
        var next = escaped.charAt(i + 1);
        if (next === "u" && i + 5 < escaped.length) {
          var hex = escaped.substring(i + 2, i + 6);
          if (/^[0-9a-f]{4}$/i.test(hex)) {
            out += String.fromCharCode(parseInt(hex, 16));
            i += 6;
            continue;
          }
        }
        if (Object.prototype.hasOwnProperty.call(map, next)) {
          out += map[next];
          i += 2;
          continue;
        }
      }
      out += ch;
      i++;
    }
    return out;
  }

  function extractAbyssDatas(html) {
    var match = /(?:const|var)\s+datas\s*=\s*"([^"]+)"/.exec(String(html || ""));
    if (!match) return null;
    var raw;
    try { raw = bytesToLatin1(decodeBase64Bytes(match[1].trim())); }
    catch (_) { return null; }
    try {
      if (raw.trim().charAt(0) === "{") return JSON.parse(raw);
    } catch (_) {}

    var payload = {};
    var slug = /"slug"\s*:\s*"([^"]+)"/.exec(raw);
    var md5Id = /"md5_id"\s*:\s*"?([0-9]+)"?/.exec(raw);
    var userId = /"user_id"\s*:\s*"?([0-9]+)"?/.exec(raw);
    var download = /"isDownload"\s*:\s*(true|false)/.exec(raw);
    if (slug) payload.slug = slug[1];
    if (md5Id) payload.md5_id = md5Id[1];
    if (userId) payload.user_id = userId[1];
    if (download) payload.isDownload = download[1] === "true";

    var media = /"media"\s*:\s*"((?:\\.|[^"\\])*)"/.exec(raw);
    if (media) payload.media = decodeEscapedBinary(media[1]);
    else {
      var marker = raw.indexOf("\"media\":\"");
      var config = raw.indexOf("\",\"config\"", marker);
      if (marker >= 0 && config > marker) {
        payload.media = decodeEscapedBinary(raw.substring(marker + 9, config));
      }
    }
    return payload;
  }

  async function decryptAbyssMedia(encryptedText, userId, slug, md5Id) {
    if (!encryptedText || !userId || !slug || !md5Id) return null;
    var raw = new Uint8Array(String(encryptedText).length);
    for (var i = 0; i < raw.length; i++) raw[i] = String(encryptedText).charCodeAt(i) & 255;
    var result = await abyssAesCtrTransform(raw, String(userId) + ":" + String(slug) + ":" + String(md5Id));
    if (!result) return null;
    try {
      var parsed = JSON.parse(bytesToUtf8(result));
      return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : null;
    } catch (_) {
      return null;
    }
  }

  function abyssSubtitles(mediaPayload, datas) {
    var list =
      (mediaPayload && (Array.isArray(mediaPayload.subtitles) ? mediaPayload.subtitles :
        Array.isArray(mediaPayload.tracks) ? mediaPayload.tracks : null)) ||
      (datas && Array.isArray(datas.subtitles) ? datas.subtitles : null) ||
      (datas && datas.config && Array.isArray(datas.config.subtitles) ? datas.config.subtitles : null) ||
      [];
    var result = [];
    for (var i = 0; i < list.length; i++) {
      var item = list[i];
      if (!item || typeof item !== "object") continue;
      var src = item.src || item.file || item.url || "";
      if (!src) continue;
      result.push({ url: String(src), lang: String(item.label || item.title || "Sub") });
    }
    return result;
  }

  async function abyssPlaylist(url, label, options, headers, subtitles) {
    if (!url) return [];
    try {
      var parsed = await hlsCandidates(url, options, label, headers, subtitles);
      if (parsed.length) {
        for (var i = 0; i < parsed.length; i++) {
          parsed[i].name = label + " (" + parsed[i].quality + ")";
          parsed[i].title = parsed[i].name;
        }
        return parsed;
      }
    } catch (_) {}
    var fallbackTitle = label === "Abyss" ? "Abyss - Auto" : label + " (Auto)";
    var fallback = candidate(
      options, url, fallbackTitle, "Auto", "m3u8", headers, subtitles
    );
    return fallback ? [fallback] : [];
  }

  function abyssLegacyDecode(encoded) {
    var charset = "RB0fpH8ZEyVLkv7c2i6MAJ5u3IKFDxlS1NTsnGaqmXYdUrtzjwObCgQP94hoeW+/=";
    var out = [];
    for (var offset = 0; offset < encoded.length; offset += 4) {
      var chunk = encoded.substring(offset, offset + 4);
      while (chunk.length < 4) chunk += "=";
      var c = [];
      for (var i = 0; i < 4; i++) {
        var index = charset.indexOf(chunk.charAt(i));
        c[i] = index < 0 ? 64 : index;
      }
      out.push((c[0] << 2) | (c[1] >>> 4));
      if (c[2] !== 64) out.push(((c[1] & 15) << 4) | (c[2] >>> 2));
      if (c[3] !== 64) out.push(((c[2] & 3) << 6) | c[3]);
    }
    return bytesToUtf8(new Uint8Array(out));
  }

  function abyssLegacyUrl(html) {
    var source = String(html || "");
    var encoded = /[\w$]+='([A-Za-z0-9+/=RB0fpH8ZEyVLkv7c2i6MAJ5u3IKFDxlS1NTsnGaqmXYdUrtzjwObCgQP94hoeW]{30,})_'/.exec(source);
    if (encoded) {
      try {
        var parsed = JSON.parse(abyssLegacyDecode(encoded[1]));
        if (parsed && parsed.domain && parsed.id) {
          return "https://" + String(parsed.domain).replace(/^\/+|\/+$/g, "") + "/" + String(parsed.id);
        }
      } catch (_) {}
    }
    var domain = /['"]domain['"]\s*:\s*['"]([^'"]+)['"]/.exec(source);
    var id = /['"]id['"]\s*:\s*['"]([^'"]+)['"]/.exec(source);
    if (domain && id) {
      return "https://" + domain[1].replace(/^\/+|\/+$/g, "") + "/" + id[1];
    }
    return "";
  }

  async function abyssSoraToken(pathValue, sizeValue) {
    var transformed = await abyssAesCtrTransform(utf8Bytes(pathValue), String(sizeValue));
    if (!transformed) return "";
    var first = encodeBase64NoPadding(transformed);
    return encodeBase64NoPadding(utf8Bytes(first));
  }

  async function abyssMediaCandidates(mediaPayload, datas, options, referer) {
    var output = [];
    var headers = {
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
      "Referer": referer
    };
    var subtitles = abyssSubtitles(mediaPayload, datas);
    var hls = mediaPayload && mediaPayload.hls;
    if (hls && typeof hls === "object") {
      var hlsLabel = String(hls.label || "");
      var hlsUrl = "";
      var hlsKeys = ["file", "url", "master", "src", "source"];
      for (var i = 0; i < hlsKeys.length; i++) {
        var value = hls[hlsKeys[i]];
        if (typeof value === "string" && value) { hlsUrl = value.replace(/\\\//g, "/"); break; }
      }
      if (hlsUrl) {
        var label = hlsLabel ? "Abyss - " + hlsLabel : "Abyss";
        output = output.concat(await abyssPlaylist(hlsUrl, label, options, headers, subtitles));
      } else if (Array.isArray(hls.sources)) {
        for (var j = 0; j < hls.sources.length; j++) {
          var item = hls.sources[j];
          if (!item || typeof item !== "object") continue;
          var playlist = item.file || item.url || item.src || "";
          if (!playlist) continue;
          playlist = String(playlist).replace(/\\\//g, "/");
          var sourceLabel = String(item.label || "Video");
          output = output.concat(await abyssPlaylist(playlist, "Abyss - " + sourceLabel, options, headers, subtitles));
        }
      }
      var hlsId = String(hls.id || "");
      if (!output.length && hlsId) {
        var fallbackUrl = "https://abyssplayer.com/#hls/" + hlsId + "/master.m3u8";
        var fallback = candidate(options, fallbackUrl, "Abyss - Auto", "Auto", "m3u8", headers, subtitles);
        if (fallback) output.push(fallback);
      }
    }

    var mp4 = mediaPayload && mediaPayload.mp4;
    if (mp4 && typeof mp4 === "object" && Array.isArray(mp4.sources)) {
      var sources = mp4.sources.filter(function (item) { return item && typeof item === "object"; });
      sources.sort(function (a, b) { return Number(b.size || 0) - Number(a.size || 0); });
      var domains = Array.isArray(mp4.domains) ? mp4.domains : [];
      for (var k = 0; k < sources.length; k++) {
        var source = sources[k];
        var sourceLabel = String(source.label || "Video");
        var size = String(source.size || "");
        var resId = String(source.res_id || "");
        var sub = String(source.sub || "");
        var direct = String(source.file || "");
        if (direct) {
          var directUrl = direct.replace(/\\\//g, "/") + "?ext=.mp4";
          var directCandidate = candidate(options, directUrl, "Abyss - " + sourceLabel + " (MP4)", sourceLabel, "mp4", headers, subtitles);
          if (directCandidate) output.push(directCandidate);
          continue;
        }
        var urlValue = String(source.url || "");
        var pathValue = String(source.path || "");
        if (urlValue && pathValue && urlValue.indexOf("sssrr.org") < 0) {
          var combined = urlValue.replace(/\\\//g, "/").replace(/\/+$/g, "") + "/" + pathValue.replace(/\\\//g, "/").replace(/^\/+/g, "");
          var combinedCandidate = candidate(options, combined, "Abyss - " + sourceLabel + " (MP4)", sourceLabel, "mp4", headers, subtitles);
          if (combinedCandidate) output.push(combinedCandidate);
          continue;
        }
        if (size && resId && sub && domains.length) {
          var domain = "";
          for (var d = 0; d < domains.length; d++) {
            var domainValue = String(domains[d] || "");
            if (domainValue && domainValue.indexOf(sub) >= 0) { domain = domainValue; break; }
          }
          if (domain) {
            var soraPath = "/mp4/" + String(datas.md5_id || "") + "/" + resId + "/" + size + "?v=" + String(datas.slug || "");
            var token = await abyssSoraToken(soraPath, size);
            if (token) {
              var normalizedDomain = /^https?:\/\//i.test(domain) ? domain : "https://" + domain;
              var soraUrl = normalizedDomain.replace(/\/+$/g, "") + "/sora/" + size + "/" + token;
              var soraCandidate = candidate(options, soraUrl, "Abyss - " + sourceLabel + " (Sora)", sourceLabel, "mp4", headers, subtitles);
              if (soraCandidate) output.push(soraCandidate);
            }
          }
        }
      }
    }
    return output;
  }

  async function abyss(url, options) {
    options = options || {};
    if (!validRequest(options) || !/^https?:\/\//i.test(String(url || ""))) return [];
    try {
      var original = new URL(String(url));
      var host = original.hostname.toLowerCase();
      var isAlias = /(^|\.)short\.icu$|(^|\.)embedplayabyss\.top$|(^|\.)abysscdn\.com$|(^|\.)abyssplayer\.com$/.test(host);
      var targetUrl = String(url);
      if (isAlias || host === "abyss.to" || host === "player.abyssplayer.com") {
        var id = original.searchParams.get("v") || "";
        if (!id) {
          var embed = /\/embed\/([^/?#]+)/i.exec(original.pathname);
          if (embed) id = embed[1];
          else id = original.pathname.split("/").filter(Boolean).pop() || "";
        }
        if (/^[A-Za-z0-9_-]+$/.test(id)) targetUrl = "https://abyssplayer.com/?v=" + encodeURIComponent(id);
      }
      var baseReferer = String(options.referer || (new URL(targetUrl)).origin + "/");
      var pageHeaders = {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
        "Referer": baseReferer,
        "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8"
      };
      var pageResponse = await request(targetUrl, pageHeaders, 12000);
      var finalUrl = pageResponse.url || targetUrl;
      var html = await pageResponse.text();
      var datas = extractAbyssDatas(html);
      if (datas) {
        var slug = String(datas.slug || "");
        var md5Id = String(datas.md5_id || "");
        var userId = String(datas.user_id || "");
        var media = datas.media;
        var mediaPayload = null;
        if (media && typeof media === "object" && !Array.isArray(media)) mediaPayload = media;
        else if (typeof media === "string") mediaPayload = await decryptAbyssMedia(media, userId, slug, md5Id);
        if (mediaPayload) {
          var videos = await abyssMediaCandidates(mediaPayload, datas, options, finalUrl);
          if (videos.length) return videos;
        }
      }

      var legacyUrl = abyssLegacyUrl(html);
      if (legacyUrl) {
        var legacyType = /\.m3u8(?:$|\?)/i.test(legacyUrl) ? "m3u8" : "mp4";
        var legacy = candidate(options, legacyUrl, "Abyss - Video", "Auto", legacyType, { Referer: finalUrl }, []);
        if (legacy) return [legacy];
      }
      return [];
    } catch (error) {
      if (options.log) options.log("[Abyss] " + String(error && error.message || error));
      return [];
    }
  }


  function packerUnbase(value, radix) {
    var token = String(value);
    if (radix >= 2 && radix <= 36) {
      var lower = token.toLowerCase();
      var digits = "0123456789abcdefghijklmnopqrstuvwxyz";
      var result = 0;
      if (!lower) return 0;
      for (var i = 0; i < lower.length; i++) {
        var digit = digits.indexOf(lower.charAt(i));
        if (digit < 0 || digit >= radix) return 0;
        result = result * radix + digit;
        if (!Number.isSafeInteger(result)) return 0;
      }
      return result;
    }

    var selector = radix > 62 ? 95 : radix > 54 ? 62 : radix > 52 ? 54 : 52;
    var alphabet95 = " !\"#$%&\\'()*+,-./0123456789:;<=>?@ABCDEFGHIJKLMNOPQRSTUVWXYZ[\\\\]^_" +
      String.fromCharCode(96) + "abcdefghijklmnopqrstuvwxyz{|}~";
    var alphabets = {
      52: "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOP",
      54: "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQR",
      62: "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ",
      95: alphabet95
    };
    var alphabet = alphabets[selector] || "";
    var total = 0;
    var reversed = token.split("").reverse();
    for (var j = 0; j < reversed.length; j++) {
      var index = alphabet.indexOf(reversed[j]);
      if (index < 0) index = 0;
      total += Math.pow(radix, j) * index;
      if (!Number.isSafeInteger(total)) return 0;
    }
    return Math.trunc(total);
  }

  function packerUnpack(script) {
    var source = String(script || "");
    var packedRegex = /eval\(function\(p,a,c,k,e,[rd]?/i;
    if (!packedRegex.test(source)) return [];
    var extractRegex = /}\s*\('(.*)',\s*(\d+),\s*(\d+),\s*'(.*?)'\.split\('\|'\)/gims;
    var matches = [];
    var match;
    while ((match = extractRegex.exec(source)) !== null) {
      var payload = match[1];
      var radix = Number(match[2]) || 10;
      var count = Number(match[3]);
      var symbols = match[4].split("|");
      if (!Number.isFinite(count) || symbols.length !== count) continue;
      var decoded = payload.replace(/\b[a-zA-Z0-9_]+\b/g, function (word) {
        var index = packerUnbase(word, radix);
        var replacement = index >= 0 && index < symbols.length ? symbols[index] : "";
        return replacement || word;
      });
      if (decoded.trim()) matches.push(decoded);
    }
    return matches;
  }

  function embedSeekHexBytes(value) {
    var hex = String(value || "").trim();
    if (!hex || hex.length % 2 !== 0 || !/^[0-9a-f]+$/i.test(hex)) return null;
    var bytes = new Uint8Array(hex.length / 2);
    for (var i = 0; i < hex.length; i += 2) {
      bytes[i / 2] = parseInt(hex.substring(i, i + 2), 16);
    }
    return bytes;
  }

  async function embedseek(url, options) {
    options = options || {};
    if (!validRequest(options) || !/^https?:\/\//i.test(String(url || ""))) return [];
    try {
      var sourceUrl = String(url);
      var id;
      if (sourceUrl.indexOf("#") >= 0) {
        id = sourceUrl.substring(sourceUrl.indexOf("#") + 1).split("&")[0];
      } else if (sourceUrl.indexOf("id=") >= 0) {
        id = sourceUrl.substring(sourceUrl.indexOf("id=") + 3).split("&")[0];
      } else {
        id = sourceUrl.substring(sourceUrl.lastIndexOf("/") + 1).split("?")[0].split("#")[0];
      }
      if (!id) return [];

      var apiUrl = "https://animostream.embedseek.online/api/v1/video?id=" + id +
        "&w=1920&h=1080&r=www.animostream.xyz";
      var requestHeaders = {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
        "Referer": String(options.referer || "https://www.animostream.xyz/")
      };
      var response = await request(apiUrl, requestHeaders, 12000);
      var hexData = String(await response.text() || "").trim();
      var encrypted = embedSeekHexBytes(hexData);
      if (!encrypted) return [];
      if (!root.crypto || !root.crypto.subtle) return [];

      var keyBytes = utf8Bytes("kiemtienmua911ca");
      var ivBytes = utf8Bytes("1234567890oiuytr");
      var key = await root.crypto.subtle.importKey("raw", keyBytes, { name: "AES-CBC" }, false, ["decrypt"]);
      var plaintext = await root.crypto.subtle.decrypt({ name: "AES-CBC", iv: ivBytes }, key, encrypted);
      var data;
      try {
        data = JSON.parse(bytesToUtf8(new Uint8Array(plaintext)));
      } catch (_) {
        return [];
      }
      if (!data || typeof data !== "object" || Array.isArray(data)) return [];

      var subtitles = [];
      var subtitleObject = data.subtitle;
      if (subtitleObject && typeof subtitleObject === "object" && !Array.isArray(subtitleObject)) {
        var languageKeys = Object.keys(subtitleObject);
        for (var i = 0; i < languageKeys.length; i++) {
          var languageKey = languageKeys[i];
          var subPath = String(subtitleObject[languageKey] || "");
          if (!subPath.trim()) continue;
          var fullSubUrl = /^https?:\/\//i.test(subPath)
            ? subPath
            : "https://animostream.embedseek.online" + subPath.split("#")[0];
          var lang = languageKey.toLowerCase() === "en"
            ? "English"
            : languageKey.toLowerCase() === "hi"
              ? "Hindi"
              : languageKey.toUpperCase();
          if (/^https?:\/\//i.test(fullSubUrl)) subtitles.push({ url: fullSubUrl, lang: lang });
        }
      }

      var mediaUrl = String(data.source || "").trim();
      if (!mediaUrl) mediaUrl = String(data.hlsVideoTiktok || "").trim();
      if (!mediaUrl) mediaUrl = String(data.cf || "").trim();
      if (!mediaUrl) return [];

      var streamHeaders = {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
        "Referer": "https://animostream.embedseek.online/"
      };

      if (/\.m3u8(?:$|[?#])/i.test(mediaUrl)) {
        var videos;
        try {
          videos = await hlsCandidates(
            mediaUrl, options, "EmbedSeek -", streamHeaders, subtitles
          );
        } catch (_) {
          videos = [];
        }
        if (videos && videos.length) return videos;
        var fallback = candidate(
          options, mediaUrl, "EmbedSeek - Auto", "Auto", "m3u8", streamHeaders, subtitles
        );
        return fallback ? [fallback] : [];
      }

      var direct = candidate(options, mediaUrl, "EmbedSeek - Video", "Auto", "mp4", streamHeaders, subtitles);
      return direct ? [direct] : [];
    } catch (error) {
      if (options.log) options.log("[EmbedSeek] " + String(error && error.message || error));
      return [];
    }
  }


  function synchronyDeobfuscate(script) {
    var api = root && root.RAW_SYNCHRONY;
    if (!api || typeof api.Deobfuscator !== "function") return null;
    var output = null;
    var consoleRef = root.console;
    var saved = {};
    try {
      if (consoleRef) {
        ["log", "warn", "error", "trace"].forEach(function (key) {
          saved[key] = consoleRef[key];
          consoleRef[key] = function () {};
        });
      }
      output = new api.Deobfuscator().deobfuscateSource(String(script || ""));
      return typeof output === "string" && output.trim() ? output : null;
    } catch (_) {
      return null;
    } finally {
      if (consoleRef) {
        ["log", "warn", "error", "trace"].forEach(function (key) {
          try {
            if (saved[key] === undefined) delete consoleRef[key];
            else consoleRef[key] = saved[key];
          } catch (_) {}
        });
      }
    }
  }

  function streamWishServerList(script, name) {
    var expression = new RegExp(name + "\\s*=\\s*\\[([\\s\\S]*?)]", "i");
    var match = expression.exec(String(script || ""));
    if (!match) return [];
    return match[1].split(",").map(function (value) {
      return value.trim().replace(/^["']|["']$/g, "");
    }).filter(Boolean);
  }

  function streamWishEmbedUrl(url) {
    var source = String(url || "");
    var marker = source.indexOf("/f/");
    return marker >= 0
      ? "https://streamwish.com/" + source.substring(marker + 3)
      : source;
  }

  function streamWishEmbedId(url) {
    var match = /.*\/[efd]\/([a-zA-Z0-9]+)/.exec(String(url || ""));
    return match ? match[1] : String(url || "");
  }

  function streamWishPick(values) {
    if (!values || !values.length) return "";
    return String(values[Math.floor(Math.random() * values.length)] || "");
  }

  function streamWishSubtitles(script, baseUrl) {
    try {
      var source = String(script || "");
      var tracksAt = source.indexOf("tracks");
      if (tracksAt < 0) return [];
      var openAt = source.indexOf("[", tracksAt);
      if (openAt < 0) return [];
      var closeAt = source.indexOf("]", openAt + 1);
      if (closeAt < 0) return [];
      var text = source.substring(openAt + 1, closeAt);
      var fixed = text.replace(/\b(file|kind|label)\b/g, function (word, _capture, offset, whole) {
        var before = whole.charAt(offset - 1);
        var after = whole.charAt(offset + word.length);
        return before === "\"" || after === "\"" ? word : "\"" + word + "\"";
      });
      var list = JSON.parse("[" + fixed + "]");
      if (!Array.isArray(list)) return [];
      var subtitles = [];
      for (var i = 0; i < list.length; i++) {
        var item = list[i];
        if (!item || typeof item !== "object" || String(item.kind || "").toLowerCase() !== "captions") continue;
        var file = String(item.file || "");
        if (!file) continue;
        var subtitleUrl = absolute(file, baseUrl);
        if (subtitleUrl && /^https:\/\//i.test(subtitleUrl)) {
          subtitles.push({ url: subtitleUrl, lang: String(item.label || "") });
        }
      }
      return subtitles;
    } catch (_) {
      return [];
    }
  }

  async function streamwish(url, options) {
    options = options || {};
    if (!validRequest(options) || !/^https?:\/\//i.test(String(url || ""))) return [];
    var originalUrl = String(url);
    var embedUrl = streamWishEmbedUrl(originalUrl);
    var embed;
    var input;
    try {
      embed = new URL(embedUrl);
      input = new URL(originalUrl);
    } catch (_) {
      return [];
    }
    var id = streamWishEmbedId(originalUrl);
    var absoluteId = /^https?:\/\//i.test(id);
    var domains = absoluteId ? [""] : ["streamwish.com", "niramirus.com", "medixiru.com"];
    var requestHeaders = Object.assign(
      {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
        "Referer": String(options.referer || options.pageHeaders && options.pageHeaders.Referer || embed.origin + "/")
      },
      options.pageHeaders || {}
    );

    for (var domainIndex = 0; domainIndex < domains.length; domainIndex++) {
      var fullUrl = absoluteId
        ? id
        : "https://" + domains[domainIndex] + "/" + id.replace(/^\/+/g, "");
      try {
        var pageResponse = await request(fullUrl, requestHeaders, 12000);
        var html = await pageResponse.text();
        var pageUrl = pageResponse.url || fullUrl;
        var scriptTags = html.match(/<script\b[^>]*>[\s\S]*?<\/script>/gi) || [];
        var mainTag = scriptTags.find(function (tag) {
          return /src\s*=\s*["'][^"']*\/main\.js(?:[?#][^"']*)?["']/i.test(tag);
        });

        if (mainTag) {
          var scriptSrc = (mainTag.match(/src\s*=\s*(["'])(.*?)\1/i) || [,"",""])[2];
          var mainScriptUrl = absolute(scriptSrc, pageUrl);
          if (!mainScriptUrl || !/^https:\/\//i.test(mainScriptUrl)) continue;
          var mainResponse = await request(mainScriptUrl, requestHeaders, 12000);
          var mainScript = await mainResponse.text();
          var cleanScript = synchronyDeobfuscate(mainScript);
          if (!cleanScript) continue;

          var dmcaServers = streamWishServerList(cleanScript, "dmca");
          var mainServers = streamWishServerList(cleanScript, "main");
          var rulesServers = streamWishServerList(cleanScript, "rules");
          var selectedServers = rulesServers.indexOf(embed.hostname) >= 0 ? mainServers : dmcaServers;
          var destination = streamWishPick(selectedServers);
          if (!destination || /[\/@?#]/.test(destination)) continue;

          var destinationUrl;
          try {
            destinationUrl = new URL("https://" + destination);
            if (destinationUrl.username || destinationUrl.password || destinationUrl.pathname !== "/" ||
                destinationUrl.search || destinationUrl.hash) continue;
          } catch (_) {
            continue;
          }

          var redirectedUrl = new URL(embedUrl);
          redirectedUrl.hostname = destinationUrl.hostname;
          redirectedUrl.port = destinationUrl.port;
          var redirectedPage = streamWishEmbedUrl(redirectedUrl.toString());
          var redirectedResponse = await request(redirectedPage, requestHeaders, 12000);
          html = await redirectedResponse.text();
          pageUrl = redirectedResponse.url || redirectedPage;
        }

        var playerScript = (html.match(/<script\b[^>]*>[\s\S]*?<\/script>/gi) || [])
          .map(function (tag) {
            return (tag.match(/<script\b[^>]*>([\s\S]*?)<\/script>/i) || [,""])[1];
          })
          .find(function (source) { return /m3u8/i.test(source); });
        if (!playerScript) continue;

        var unpacked = playerScript;
        if (playerScript.indexOf("eval(function(p,a,c") >= 0) {
          var unpackedParts = packerUnpack(playerScript);
          if (!unpackedParts.length) continue;
          unpacked = unpackedParts.join(" ");
        }

        var masterMatch = /https[^"]*m3u8[^"]*/i.exec(unpacked);
        if (!masterMatch || !masterMatch[0]) continue;
        var masterUrl = absolute(masterMatch[0], pageUrl);
        if (!masterUrl || !/^https:\/\//i.test(masterUrl)) continue;

        var subtitles = streamWishSubtitles(unpacked, masterUrl);
        var masterOrigin = new URL(masterUrl).origin;
        var streamHeaders = {
          "User-Agent": requestHeaders["User-Agent"],
          "Referer": masterOrigin + "/"
        };
        var videos = await hlsCandidates(
          masterUrl, options, "StreamWish -", streamHeaders, subtitles
        );
        if (videos.length) return videos;
      } catch (error) {
        if (absoluteId) {
          if (options.log) options.log("[StreamWish] " + String(error && error.message || error));
          return [];
        }
      }
    }
    return [];
  }


  function htmlAttribute(tag, name) {
    var re = new RegExp("\\b" + name + "\\s*=\\s*(?:\"([^\"]*)\"|'([^']*)'|([^\\s>]+))", "i");
    var match = String(tag || "").match(re);
    return match ? (match[1] || match[2] || match[3] || "") : "";
  }

  function openingTagWithClass(html, tagName, className) {
    var tags = String(html || "").match(new RegExp("<" + tagName + "\\b[^>]*>", "gi")) || [];
    for (var i = 0; i < tags.length; i++) {
      var classValue = htmlAttribute(tags[i], "class").split(/\s+/);
      if (classValue.indexOf(className) >= 0) return tags[i];
    }
    return "";
  }

  function gogoDigits(html, tagName, className, marker) {
    var tag = className === "body"
      ? ((String(html || "").match(/<body\b[^>]*>/i) || [""])[0])
      : openingTagWithClass(html, tagName, className);
    var cls = htmlAttribute(tag, "class");
    var value = cls.substring(cls.indexOf(marker) + marker.length);
    return new Uint8Array(Array.from(value).filter(function (ch) { return /\d/.test(ch); }).map(function (ch) { return ch.charCodeAt(0); }));
  }

  async function aesCbc(data, keyBytes, ivBytes, operation) {
    if (!root.crypto || !root.crypto.subtle) throw new Error("AES-CBC requires WebCrypto");
    var key = await root.crypto.subtle.importKey("raw", keyBytes, { name: "AES-CBC" }, false, [operation]);
    var result = await root.crypto.subtle[operation]({ name: "AES-CBC", iv: ivBytes }, key, data);
    return new Uint8Array(result);
  }

  async function gogostream(serverUrl, options) {
    options = options || {};
    if (!validRequest(options) || !/^https?:\/\//i.test(String(serverUrl || ""))) return [];
    try {
      var page = await request(serverUrl, options.pageHeaders || {}, 12000);
      var html = await page.text();
      var iv = gogoDigits(html, "div", "wrapper", "container-");
      var secretKey = gogoDigits(html, "body", "body", "container-");
      var decryptKey = gogoDigits(html, "div", "videocontent", "videocontent-");
      var scriptTag = (html.match(/<script\b[^>]*data-value=[^>]*>/i) || [""])[0];
      var encryptedParams = htmlAttribute(scriptTag, "data-value");
      if (!iv.length || !secretKey.length || !decryptKey.length || !encryptedParams) return [];
      var decodedParams = bytesToUtf8(await aesCbc(decodeBase64Bytes(encryptedParams), secretKey, iv, "decrypt"));
      decodedParams = decodedParams.substring(decodedParams.indexOf("&") + 1);
      var input = new URL(serverUrl);
      var id = input.searchParams.get("id");
      if (!id) return [];
      var encryptedId = encodeBase64NoPadding(await aesCbc(utf8Bytes(id), secretKey, iv, "encrypt"));
      var ajaxUrl = input.origin + "/encrypt-ajax.php?id=" + encodeURIComponent(encryptedId) +
        "&" + decodedParams + "&alias=" + encodeURIComponent(id);
      var ajax = await request(ajaxUrl, { "X-Requested-With": "XMLHttpRequest" }, 10000);
      var envelope = await ajax.json();
      if (!envelope || typeof envelope.data !== "string") return [];
      var decryptedJson = bytesToUtf8(await aesCbc(decodeBase64Bytes(envelope.data), decryptKey, iv, "decrypt"));
      var decoded = JSON.parse(decryptedJson);
      var sources = decoded && decoded.source;
      if (!Array.isArray(sources)) return [];
      var prefix = input.searchParams.has("token") ? "Gogostream - " : "Vidstreaming - ";
      var out = [];
      if (sources.length === 1 && String(sources[0].type || "").toLowerCase() === "hls") {
        return await hlsCandidates(sources[0].file, options, prefix, { Referer: serverUrl }, options.subtitles || []);
      }
      for (var i = 0; i < sources.length; i++) {
        var item = sources[i] || {};
        if (!item.file || !/^https:\/\//i.test(item.file)) continue;
        var label = prefix + String(item.label || "Auto");
        var video = candidate(options, item.file, label, String(item.label || "Auto"), "mp4", { Referer: serverUrl }, options.subtitles || []);
        if (video) out.push(video);
      }
      return out;
    } catch (error) {
      if (options.log) options.log("[GogoStream] " + String(error && error.message || error));
      return [];
    }
  }

  function decodeOkruOptions(value) {
    var raw = String(value || "")
      .replace(/&quot;/gi, "\"")
      .replace(/&#39;|&apos;/gi, "'")
      .replace(/&amp;/gi, "&")
      .replace(/\\u0026/gi, "&")
      .replace(/\\\//g, "/");
    try {
      return JSON.parse(raw);
    } catch (_) {}
    var out = {};
    ["ondemandHls", "ondemandDash"].forEach(function (key) {
      var quoted = new RegExp("[\"']?" + key + "[\"']?\\s*:\\s*[\"']([^\"']+)[\"']", "i");
      var match = quoted.exec(raw);
      if (match) out[key] = match[1].replace(/\\u0026/gi, "&").replace(/\\\//g, "/");
    });
    var videos = raw.match(/"videos"\s*:\s*(\[[\s\S]*?\])/i);
    if (videos) {
      try { out.videos = JSON.parse(videos[1]); } catch (_) {}
    }
    return out;
  }

  function okruQuality(name, fixQualities) {
    var value = String(name || "").replace(/^\"|\"$/g, "");
    if (!fixQualities) return value || "Auto";
    var map = { ultra: "2160p", quad: "1440p", full: "1080p", hd: "720p", sd: "480p", low: "360p", lowest: "240p", mobile: "144p" };
    return map[value.toLowerCase()] || value || "Auto";
  }

  async function okru(url, options) {
    options = options || {};
    if (!validRequest(options) || !/^https?:\/\//i.test(String(url || ""))) return [];
    try {
      var headers = options.pageHeaders || {};
      var page = await request(url, headers, 12000);
      var html = await page.text();
      var tag = (html.match(/<div\b[^>]*data-options=[^>]*>/i) || [""])[0];
      var rawOptions = htmlAttribute(tag, "data-options");
      if (!rawOptions) return [];
      var data = decodeOkruOptions(rawOptions);
      var prefix = String(options.labelPrefix || "");
      if (data.ondemandHls) {
        return await hlsCandidates(data.ondemandHls, options, (prefix ? prefix + " " : "") + "Okru:", headers, options.subtitles || []);
      }
      if (data.ondemandDash) {
        var dash = candidate(options, data.ondemandDash, (prefix ? prefix + " " : "") + "Okru: Dash", "Auto", "mpd", headers, options.subtitles || []);
        return dash ? [dash] : [];
      }
      var videos = Array.isArray(data.videos) ? data.videos.slice().reverse() : [];
      var out = [];
      videos.forEach(function (item) {
        if (!item || !item.url || !/^https?:\/\//i.test(item.url)) return;
        var q = okruQuality(item.name, options.fixQualities !== false);
        var label = (prefix ? prefix + " " : "") + "Okru:" + q;
        var video = candidate(options, item.url, label, q, "mp4", headers, options.subtitles || []);
        if (video) out.push(video);
      });
      return out;
    } catch (error) {
      if (options.log) options.log("[OK.ru] " + String(error && error.message || error));
      return [];
    }
  }

  async function mp4upload(url, options) {
    options = options || {};
    if (!validRequest(options) || !/^https?:\/\//i.test(String(url || ""))) return [];
    try {
      var headers = Object.assign({}, options.pageHeaders || {}, { Referer: "https://mp4upload.com/" });
      var page = await request(url, headers, 12000);
      var html = await page.text();
      var scripts = html.match(/<script\b[^>]*>[\s\S]*?<\/script>/gi) || [];
      var script = scripts.map(function (tag) {
        return (tag.match(/<script\b[^>]*>([\s\S]*?)<\/script>/i) || [,""])[1];
      }).find(function (body) {
        return /eval\(function\(p,a,c,k,e,d\)/i.test(body) || /player\.src|\.src\(/i.test(body);
      }) || "";
      if (!script) return [];
      if (/eval\(function\(p,a,c,k,e,d\)/i.test(script)) {
        var unpacked = packerUnpack(script);
        if (unpacked.length) script = unpacked.join("\n");
      }
      var videoUrl = (script.match(/\.src\s*\(\s*["']([^"']+)["']\s*\)/i) ||
        script.match(/\bsrc\s*:\s*["']([^"']+)["']/i) || [,""])[1];
      if (!videoUrl || !/^https?:\/\//i.test(videoUrl)) return [];
      var height = (script.match(/\WHEIGHT=(\d+)/i) || [,""])[1];
      var qualityLabel = height ? height + "p" : "Unknown resolution";
      var title = (options.labelPrefix ? options.labelPrefix + " " : "") + "Mp4Upload - " + qualityLabel;
      var video = candidate(options, videoUrl, title, height ? quality(height) : "Auto", "mp4", headers, options.subtitles || []);
      return video ? [video] : [];
    } catch (error) {
      if (options.log) options.log("[Mp4Upload] " + String(error && error.message || error));
      return [];
    }
  }

  async function streamlare(url, options) {
    options = options || {};
    if (!validRequest(options) || !/^https?:\/\//i.test(String(url || ""))) return [];
    try {
      var id = new URL(url).pathname.split("/").filter(Boolean).pop();
      if (!id) return [];
      var response = await request("https://slwatch.co/api/video/stream/get", {}, 10000, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: id })
      });
      var body = await response.text();
      var type = (body.match(/"type"\s*:\s*"([^"]+)"/i) || [, ""])[1];
      var prefix = String(options.labelPrefix || "");
      if (type === "hls") {
        var master = (body.match(/"file"\s*:\s*"([^"]+)"/i) || [, ""])[1] || "";
        master = master.replace(/\\\//g, "/").replace(/&amp;/g, "&");
        if (!/^https:\/\//i.test(master)) return [];
        return await hlsCandidates(master, options, (prefix ? prefix + " " : "") + "Streamlare:", {}, options.subtitles || []);
      }

      // The Kotlin extractor iterates each "label" block, POSTs its "file"
      // API URL, then uses the final redirect URL as the actual media source.
      var blocks = body.split(/"label"\s*:\s*"/i).slice(1), out = [];
      for (var i = 0; i < blocks.length; i++) {
        var block = blocks[i];
        var label = block.split('"')[0].replace(/\\"/g, '"');
        var apiUrl = (block.match(/"file"\s*:\s*"([^"]+)"/i) || [, ""])[1] || "";
        apiUrl = apiUrl.replace(/\\\//g, "/").replace(/\\\\/g, "");
        if (!/^https?:\/\//i.test(apiUrl)) continue;
        var redirected = await request(apiUrl, {}, 10000, { method: "POST" });
        var mediaUrl = redirected.url || apiUrl;
        if (!/^https:\/\//i.test(mediaUrl)) continue;
        var title = (prefix ? prefix + " " : "") + "Streamlare:" + (label || "Auto");
        var video = candidate(options, mediaUrl, title, label || "Auto", "mp4", {}, options.subtitles || []);
        if (video) out.push(video);
      }
      return out;
    } catch (error) {
      if (options.log) options.log("[Streamlare] " + String(error && error.message || error));
      return [];
    }
  }


  function vidhideTracks(script, baseUrl) {
    var match = String(script || "").match(/tracks\s*[:=]\s*\[([\s\S]*?)\]/i);
    if (!match) return [];
    var blocks = match[1].match(/\{[^{}]*\}/g) || [];
    var tracks = [];
    for (var i = 0; i < blocks.length; i++) {
      var block = blocks[i];
      var kind = (block.match(/kind\s*:\s*["']([^"']+)["']/i) || [, ""])[1];
      if (String(kind).toLowerCase() !== "captions") continue;
      var file = (block.match(/file\s*:\s*["']([^"']+)["']/i) || [, ""])[1];
      var label = (block.match(/label\s*:\s*["']([^"']+)["']/i) || [, ""])[1] || "Subtitle";
      if (!file) continue;
      var fixed = absolute(file, baseUrl);
      if (fixed && /^https:\/\//i.test(fixed) && !tracks.some(function (item) { return item.url === fixed; })) {
        tracks.push({ url: fixed, lang: label });
      }
    }
    return tracks;
  }

  async function vidhide(url, options) {
    options = options || {};
    if (!validRequest(options) || !/^https?:\/\//i.test(String(url || ""))) return [];
    try {
      var headers = options.pageHeaders || {};
      var response = await request(url, headers, 12000);
      var pageUrl = response.url || url;
      var html = await response.text();
      var scripts = html.match(/<script\b[^>]*>[\s\S]*?<\/script>/gi) || [];
      var scriptTag = scripts.find(function (tag) { return /eval\(function\(p,a,c,k,e,d\)/i.test(tag); }) || "";
      if (!scriptTag) return [];
      var unpacked = packerUnpack(scriptTag);
      var script = unpacked.length ? unpacked.join("\n") : scriptTag;
      var urls = [], matches = script.match(/["']((?:https?:\/)?\/[^"'<>]*m3u8[^"'<>]*)["']/gi) || [];
      for (var i = 0; i < matches.length; i++) {
        var value = (matches[i].match(/["']((?:https?:\/)?\/[^"'<>]*m3u8[^"'<>]*)["']/i) || [, ""])[1];
        var fixed = absolute(value, pageUrl);
        if (fixed && /^https:\/\//i.test(fixed) && urls.indexOf(fixed) < 0) urls.push(fixed);
      }
      if (!urls.length) return [];
      var subtitles = vidhideTracks(script, pageUrl);
      var streamHeaders = Object.assign({}, headers, { Referer: String(url) });
      var out = [];
      for (var j = 0; j < urls.length; j++) {
        out = out.concat(await hlsCandidates(
          urls[j],
          options,
          (options.labelPrefix ? String(options.labelPrefix) + " " : "") + "VidHide:",
          streamHeaders,
          subtitles
        ));
      }
      return out;
    } catch (error) {
      if (options.log) options.log("[VidHide] " + String(error && error.message || error));
      return [];
    }
  }

  function vidaraFileCode(url) {
    try {
      var input = new URL(String(url || ""));
      if (input.hash && input.hash.length > 1) return input.hash.substring(1);
      var parts = input.pathname.split("/").filter(Boolean);
      var eIndex = parts.lastIndexOf("e");
      if (eIndex >= 0 && parts[eIndex + 1]) return parts[eIndex + 1];
      return parts.length ? parts[parts.length - 1] : "";
    } catch (_) {
      return "";
    }
  }

  function decodeVidaraHex(value) {
    var hex = String(value || "").trim();
    if (!hex || !/^[0-9a-f]+$/i.test(hex)) return "";
    var out = "";
    for (var i = 0; i < hex.length; i += 2) out += String.fromCharCode(parseInt(hex.substring(i, i + 2), 16));
    return out.split("").reverse().join("");
  }

  async function vidara(url, options) {
    options = options || {};
    if (!validRequest(options) || !/^https?:\/\//i.test(String(url || ""))) return [];
    try {
      var input = new URL(String(url));
      var host = input.host;
      var filecode = vidaraFileCode(url);
      if (!filecode) return [];
      var base = input.protocol + "//" + host;
      var userAgent = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";
      var headers = {
        "User-Agent": userAgent,
        "Referer": base + "/"
      };
      var streamingUrl = "";
      if (/^upns\.pro$/i.test(host) || /upns\.pro$/i.test(host)) {
        var apiResponse = await request(base + "/api/v1/video?id=" + filecode, headers, 12000);
        var decoded = decodeVidaraHex(await apiResponse.text());
        if (!decoded) return [];
        var data;
        try { data = JSON.parse(decoded); } catch (_) { data = null; }
        streamingUrl = data && (data.file || data.streaming_url) || "";
      } else {
        headers.Origin = base;
        var api = await request(base + "/api/stream", headers, 12000, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ filecode: filecode, device: "android" })
        });
        var payload;
        try { payload = await api.json(); } catch (_) { payload = null; }
        streamingUrl = payload && payload.streaming_url || "";
      }
      if (!streamingUrl || !/^https:\/\//i.test(streamingUrl)) return [];
      // Kotlin's PlaylistUtils receives the original embed URL as its Referer.
      // The API request uses the host root; the media/playlist request uses the embed.
      var streamHeaders = {
        "User-Agent": userAgent,
        Referer: String(url)
      };
      return await hlsCandidates(
        streamingUrl,
        options,
        (options.labelPrefix ? String(options.labelPrefix) + " " : "") + "Vidara:",
        streamHeaders,
        options.subtitles || []
      );
    } catch (error) {
      if (options.log) options.log("[Vidara] " + String(error && error.message || error));
      return [];
    }
  }

  root.RAWAnimeExtractors = {
    streamwish: streamwish,
    embedseek: embedseek,
    unpackPacker: packerUnpack,
    gogostream: gogostream,
    okru: okru,
    mp4upload: mp4upload,
    streamlare: streamlare,
    abyss: abyss,
    dood: dood,
    streamtape: streamtape,
    vidmoly: vidmoly,
    vidhide: vidhide,
    vidara: vidara,
    hlsCandidates: hlsCandidates
  };
})(globalThis);
/* END RAW SHARED EXTRACTORS */
