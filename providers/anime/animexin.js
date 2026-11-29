/* AnimeXin — Kotlin AnimeXin API contract, provider-specific AniList identity and native HLS relay.
 * Encrypted playlist key dependencies fail closed; RAW WebView/session resolution is used for supported embeds.
 */
var AST_ID="animexin",AST_BASE="https://anime.uniquestream.net";
function astCtx(){return(globalThis&&globalThis.__CALL_ARGS__)||{};}
var AST_USER_AGENT="Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";
async function astFetch(u){var t;var r=await Promise.race([fetch(u,{headers:{"Accept":"application/json","User-Agent":AST_USER_AGENT,"Referer":AST_BASE+"/"}}),new Promise(function(_,j){t=setTimeout(function(){j(new Error("timeout"));},10000);})]).finally(function(){clearTimeout(t);});if(!r||!r.ok)throw new Error("HTTP "+(r?r.status:"network"));return r;}
function astNorm(s){return String(s||"").toLowerCase().normalize?String(s||"").toLowerCase().normalize("NFKC").replace(/[^a-z0-9]+/g," ").trim():String(s||"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim();}
function astAbs(u,b){try{return new URL(u,b||AST_BASE).toString();}catch(_){return u;}}
async function astMeta(id,c){var a=[].concat(c.title||[],c.titles||[],c.aliases||[]).map(function(x){return typeof x==="string"?x:x&&(x.english||x.romaji||x.native)||"";}).filter(Boolean);if(a.length)return{id:String(id),titles:a};var q="query($id:Int){Media(id:$id,type:ANIME){id title{english romaji native userPreferred} synonyms}}";var r=await(await fetch("https://graphql.anilist.co",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({query:q,variables:{id:Number(id)}})})).json();var m=r&&r.data&&r.data.Media;if(!m||String(m.id)!==String(id))throw new Error("AniList mismatch");return{id:String(m.id),titles:[m.title&&m.title.userPreferred,m.title&&m.title.english,m.title&&m.title.romaji,m.title&&m.title.native].concat(m.synonyms||[]).filter(Boolean)};}
async function astFind(meta,c){var map=c.providerMappings&&c.providerMappings.animexin;if(map){var v=typeof map==="object"?(map.contentId||map.id):map;if(v)return String(v);}var data=await(await astFetch(AST_BASE+"/api/v1/search?query="+encodeURIComponent(meta.titles[0]||"")+"&page=1&limit=24")).json(),all=(data.series||[]).concat(data.movies||[]),hits=all.filter(function(x){return meta.titles.some(function(t){return astNorm(t)===astNorm(x.title);});});var ids=Array.from(new Set(hits.map(function(x){return String(x.content_id||"");}).filter(Boolean)));return ids.length===1?ids[0]:"";}
function astQ(h){var n=Number(h||0);return n>=2160?"2160p":n>=1440?"1440p":n>=1080?"1080p":n>=720?"720p":n>=480?"480p":n>=360?"360p":n>=240?"240p":n>=144?"144p":"Auto";}
function astLocaleName(locale){var key=String(locale||"").toLowerCase();var labels={"ja-jp":"Japanese (RAW)","en-us":"English","de-de":"German","fr-fr":"French","it-it":"Italian","es-es":"Spanish (Spain)","es-419":"Spanish (LATAM)","pt-br":"Portuguese (Brazil)","ru-ru":"Russian","ar-sa":"Arabic","hi-in":"Hindi","te-in":"Telugu","ta-in":"Tamil","th-th":"Thai","vi-vn":"Vietnamese","id-id":"Indonesian","ms-my":"Malay","zh-cn":"Chinese (Simplified)","zh-hk":"Chinese (Traditional)"};return labels[key]||String(locale||"Unknown");}
function astUriAttribute(line){var m=line.match(/\bURI=(?:"([^"]+)"|'([^']+)'|([^,\s]+))/i);return m?(m[1]||m[2]||m[3]||""):"";}
function astHasNativeKeyDependency(body){var lines=String(body||"").split(/\r?\n/);for(var i=0;i<lines.length;i++){if(!/^#EXT-X-(?:SESSION-)?KEY:/i.test(lines[i]))continue;var method=(lines[i].match(/\bMETHOD=([^,]+)/i)||[])[1]||"";if(String(method).toUpperCase()==="NONE")continue;var uri=astUriAttribute(lines[i]);if(!uri||!/^data:/i.test(uri))return true;}return false;}
async function astFetchPlaylist(url){var t;var res=await Promise.race([fetch(url,{headers:{"Accept":"application/vnd.apple.mpegurl,application/x-mpegURL,*/*","User-Agent":AST_USER_AGENT,"Referer":AST_BASE+"/"}}),new Promise(function(_,reject){t=setTimeout(function(){reject(new Error("AnimeXin playlist timeout"));},10000);})]).finally(function(){clearTimeout(t);});if(!res||!res.ok)throw new Error("AnimeXin playlist HTTP "+(res?res.status:"network"));return await res.text();}
async function astInspectPlaylist(url,depth,visited){if(depth>4)return{ok:false};if(visited[url])return{ok:true,cycle:true,variants:[],audio:false};visited[url]=true;var body;try{body=await astFetchPlaylist(url);}catch(e){console.log("[AnimeXin] playlist unavailable: "+String(e&&e.message||e));return{ok:false};}if(body.indexOf("#EXTM3U")<0||astHasNativeKeyDependency(body))return{ok:false};var lines=body.split(/\r?\n/),variants=[],audio=false,hasVariant=false;
for(var i=0;i<lines.length;i++){var line=lines[i].trim();if(line.indexOf("#EXT-X-STREAM-INF:")===0){hasVariant=true;var height=(line.match(/RESOLUTION=\d+x(\d+)/i)||[])[1]||"",next="";for(var j=i+1;j<lines.length;j++){var value=lines[j].trim();if(value&&value.charAt(0)!=="#"){next=value;break;}}if(!next)return{ok:false};var childUrl=astAbs(next,url),child=await astInspectPlaylist(childUrl,depth+1,visited);if(!child.ok)return{ok:false};if(child.audio){audio=true;}else if(child.variants&&child.variants.length){child.variants.forEach(function(v){variants.push({url:v.url,quality:v.quality&&v.quality!=="Auto"?v.quality:astQ(height),audio:!!v.audio});});}else{variants.push({url:childUrl,quality:astQ(height),audio:false});}}
if(/^#EXT-X-MEDIA:/i.test(line)&&/\bTYPE=AUDIO\b/i.test(line)){var audioUri=astUriAttribute(line);if(audioUri){audio=true;var audioUrl=astAbs(audioUri,url),audioInfo=await astInspectPlaylist(audioUrl,depth+1,visited);if(!audioInfo.ok)return{ok:false};}}}
if(hasVariant&&audio)return{ok:true,master:true,audio:true,variants:[]};if(hasVariant)return{ok:true,master:true,audio:false,variants:variants};return{ok:true,master:false,audio:false,variants:[]};}
function astLocaleName(locale){var key=String(locale||"").toLowerCase();var labels={"ja-jp":"Japanese (RAW)","en-us":"English","de-de":"German","fr-fr":"French","it-it":"Italian","es-es":"Spanish (Spain)","es-419":"Spanish (LATAM)","pt-br":"Portuguese (Brazil)","ru-ru":"Russian","ar-sa":"Arabic","hi-in":"Hindi","te-in":"Telugu","ta-in":"Tamil","th-th":"Thai","vi-vn":"Vietnamese","id-id":"Indonesian","ms-my":"Malay","zh-cn":"Chinese (Simplified)","zh-hk":"Chinese (Traditional)"};return labels[key]||String(locale||"Unknown");}
async function astHls(url,locale,id,ep,hardSubLocale){if(!url||!/^https:\/\//i.test(url))return[];var info=await astInspectPlaylist(url,0,{});if(!info.ok)return[];var localeLabel=astLocaleName(locale),label=hardSubLocale?localeLabel+" [Hardsub: "+astLocaleName(hardSubLocale)+"]":localeLabel,headers={"User-Agent":AST_USER_AGENT,"Referer":AST_BASE+"/"};function candidate(mediaUrl,quality){var finalUrl=mediaUrl,finalHeaders=headers;var host=typeof globalThis!=="undefined"?globalThis.RAW_HOST:null;if(host&&typeof host.createAnimeMediaProxy==="function"){try{var local=String(host.createAnimeMediaProxy({url:mediaUrl,headers:headers,options:{rewriteManifests:true}})||"");if(/^http:\/\/127\.0\.0\.1:\d+\/raw-anime\//i.test(local)){finalUrl=local;finalHeaders={};}}catch(error){console.log("["+AST_ID+"] native HLS relay: "+String(error&&error.message||error));return null;}}return{name:label+(quality&&quality!=="Auto"?" - "+quality:""),title:label+(quality&&quality!=="Auto"?" - "+quality:""),url:finalUrl,quality:finalUrl===mediaUrl?(quality||"Auto"):"Auto",type:"m3u8",provider:AST_ID,language:locale,headers:finalHeaders,subtitles:[],anilistId:id,episodeNumber:ep};}var result=[];if(info.audio)result=[candidate(url,"Auto")];else if(info.variants&&info.variants.length)result=info.variants.map(function(v){return candidate(v.url,v.quality);});else result=[candidate(url,"Auto")];return result.filter(Boolean);}
async function astBaseProviderGetStreams(anilistId,mediaType,season,episode,extra){try{var c=Object.assign({},astCtx(),extra||{}),id=String(anilistId||c.anilistId||""),ep=Number(episode||c.episodeNumber||0);if(mediaType!=="anime"||!/^[1-9]\d*$/.test(id)||!Number.isFinite(ep)||ep<=0)return[];var meta=await astMeta(id,c),cid=await astFind(meta,c);if(!cid)return[];var details=await(await astFetch(AST_BASE+"/api/v1/series/"+cid)).json(),seasons=details.seasons||[],wantSeason=Number(season||c.season||0),matches=[];for(var s=0;s<seasons.length;s++){var sn=Number(seasons[s].season_number||s+1),sid=seasons[s].content_id;if(!sid||(wantSeason&&sn!==wantSeason))continue;var count=Number(seasons[s].episode_count||20),pages=Math.max(1,Math.ceil(count/20)),seasonItems=[];for(var pg=1;pg<=pages;pg++){var ed=await(await astFetch(AST_BASE+"/api/v1/season/"+sid+"/episodes?limit=20&page="+pg)).json(),pageItems=Array.isArray(ed)?ed:(ed.episodes||ed.items||[]);seasonItems=seasonItems.concat(pageItems);if(pageItems.length===0)break;}seasonItems.forEach(function(x){if(Math.abs(Number(x.episode_number)-ep)<0.0001&&x.content_id)matches.push({episode:x,season:sn});});}var uniqueMatches={},unique=[];matches.forEach(function(x){var key=String(x.episode.content_id);if(!uniqueMatches[key]){uniqueMatches[key]=true;unique.push(x);}});if(unique.length!==1){if(unique.length>1)console.log("[AnimeStream] ambiguous episode number "+ep+" across seasons; pass exact season to resolve safely");return[];}var selected=unique[0].episode;var media=await(await astFetch(AST_BASE+"/api/v1/episode/"+selected.content_id+"/media/hls/ja-JP")).json(),versions=media.versions&&media.versions.hls||[],all=[];if(media.hls)all.push(media.hls);all=all.concat(versions);var pref=String(c.preferredAudio||"sub").toLowerCase();function audioRank(item){var locale=String(item.locale||"").toLowerCase();if(pref==="dub"||pref==="en"||pref==="en-us"||pref==="english")return locale.indexOf("en")===0?0:1;if(pref==="hi"||pref==="hi-in"||pref==="hindi")return locale.indexOf("hi")===0?0:1;if(pref==="ja"||pref==="ja-jp"||pref==="sub"||pref==="japanese")return locale.indexOf("ja")===0?0:1;return locale.indexOf(pref)>=0?0:1;}all.sort(function(a,b){return audioRank(a)-audioRank(b);});var out=[],seenLocales={};for(var k=0;k<all.length;k++){var item=all[k]||{},locale=item.locale||"ja-JP",playlist=item.playlist||"",label=astLocaleName(locale);if(!playlist||seenLocales[label])continue;seenLocales[label]=true;var main=await astHls(astAbs(playlist,AST_BASE),locale,id,ep,"");out=out.concat(main);var hardSubs=item.hard_subs||item.hardSubs||[];for(var h=0;h<hardSubs.length;h++){var sub=hardSubs[h]||{},subPlaylist=sub.playlist||"";if(!subPlaylist)continue;out=out.concat(await astHls(astAbs(subPlaylist,AST_BASE),locale,id,ep,sub.locale||"en-US"));}}var seen={};return out.filter(function(x){if(!x||seen[x.url])return false;seen[x.url]=1;return true;});}catch(e){console.log("[AnimeStream] "+String(e&&e.message||e));return[];}}

var astBaseGetStreams=astBaseProviderGetStreams;
function astB64Bytes(value){
 var raw=atob(String(value||"").replace(/\s+/g,""));
 var out=new Uint8Array(raw.length);
 for(var i=0;i<raw.length;i++)out[i]=raw.charCodeAt(i);
 return out;
}
function astBytesB64(bytes){
 var raw="";
 for(var i=0;i<bytes.length;i++)raw+=String.fromCharCode(bytes[i]);
 return btoa(raw);
}
async function astCryptoHandler(value,ivBytes,keyBytes,encrypt){
 if(typeof crypto==="undefined"||!crypto.subtle)throw new Error("WebCrypto AES-CBC unavailable");
 var key=await crypto.subtle.importKey("raw",keyBytes,{name:"AES-CBC"},false,[encrypt?"encrypt":"decrypt"]);
 if(encrypt){
  var encrypted=await crypto.subtle.encrypt({name:"AES-CBC",iv:ivBytes},key,new TextEncoder().encode(String(value)));
  return astBytesB64(new Uint8Array(encrypted));
 }
 var decrypted=await crypto.subtle.decrypt({name:"AES-CBC",iv:ivBytes},key,astB64Bytes(value));
 return new TextDecoder().decode(decrypted);
}
function astClassValue(html,tag,classNeedle){
 var re=new RegExp("<"+tag+"\\b[^>]*class\\s*=\\s*(['\"])([^'\"]*)\\1[^>]*>","i");
 var m=re.exec(String(html||""));
 if(!m||String(m[2]).indexOf(classNeedle)<0)return "";
 return String(m[2]);
}
async function astVidstreaming(embedUrl,label,id,ep,language){
 try{
  var page=await fetch(embedUrl,{headers:{"User-Agent":AST_USER_AGENT,"Accept":"text/html,application/xhtml+xml,*/*","Referer":embedUrl}});
  if(!page||!page.ok)throw new Error("Vidstreaming page HTTP "+(page?page.status:"network"));
  var html=await page.text();
  var wrapper=astClassValue(html,"div","wrapper"),body=astClassValue(html,"body","container-"),content=astClassValue(html,"div","videocontent");
  var ivDigits=(wrapper.match(/container-(\d+)/i)||[])[1]||"";
  var keyDigits=(body.match(/container-(\d+)/i)||[])[1]||"";
  var decryptDigits=(content.match(/videocontent-(\d+)/i)||[])[1]||"";
  if(!ivDigits||!keyDigits||!decryptDigits)throw new Error("Vidstreaming AES material missing");
  var script=(html.match(/<script\b[^>]*data-value=(['"])(.*?)\1[^>]*>/i)||[])[2]||"";
  if(!script)throw new Error("Vidstreaming encrypted AJAX parameters missing");
  var iv=new TextEncoder().encode(ivDigits),secretKey=new TextEncoder().encode(keyDigits),decryptKey=new TextEncoder().encode(decryptDigits);
  if(iv.length!==16||[16,24,32].indexOf(secretKey.length)<0||[16,24,32].indexOf(decryptKey.length)<0)throw new Error("Vidstreaming AES key dimensions invalid");
  var decryptedParams=await astCryptoHandler(script,iv,secretKey,false);
  var amp=decryptedParams.indexOf("&"),ajaxParams=amp>=0?decryptedParams.substring(amp+1):decryptedParams;
  var parsed=new URL(embedUrl),sourceId=parsed.searchParams.get("id");
  if(!sourceId)throw new Error("Vidstreaming source ID missing");
  var encryptedId=await astCryptoHandler(sourceId,iv,secretKey,true);
  var ajaxUrl="https://"+parsed.host+"/encrypt-ajax.php?id="+encodeURIComponent(encryptedId)+"&"+ajaxParams+"&alias="+encodeURIComponent(sourceId);
  var ajax=await fetch(ajaxUrl,{headers:{"User-Agent":AST_USER_AGENT,"Accept":"application/json, text/plain, */*","Referer":embedUrl,"X-Requested-With":"XMLHttpRequest"}});
  if(!ajax||!ajax.ok)throw new Error("Vidstreaming AJAX HTTP "+(ajax?ajax.status:"network"));
  var ajaxJson=await ajax.json(),encryptedData=ajaxJson&&ajaxJson.data;
  if(typeof encryptedData!=="string"||!encryptedData)throw new Error("Vidstreaming encrypted source payload missing");
  var plain=await astCryptoHandler(encryptedData,iv,decryptKey,false),decoded=JSON.parse(plain),sources=decoded&&decoded.source;
  if(!Array.isArray(sources)||!sources.length)return[];
  var qualitySuffix=parsed.searchParams.has("token")?" (Vid-mp4 - Gogostream)":" (Vid-mp4 - Vidstreaming)";
  var prefix=String(label||"AnimeXin"),headers={"User-Agent":AST_USER_AGENT,"Referer":embedUrl},out=[],auto=[];
  if(sources.length===1&&String(sources[0].type||"").toLowerCase()==="hls"){
    var hlsUrl=String(sources[0].file||"");
    if(!/^https:\/\//i.test(hlsUrl))return[];
    return await astHls(hlsUrl,language||"multi",String(id),Number(ep),"");
  }
  for(var i=0;i<sources.length;i++){
    var source=sources[i]||{},file=String(source.file||"");
    if(!/^https:\/\//i.test(file))continue;
    if(String(source.type||"").toLowerCase()==="hls"){
      out=out.concat(await astHls(file,language||"multi",String(id),Number(ep),""));
      continue;
    }
    var rawLabel=String(source.label||"Auto").toLowerCase().replace(/\s+/g,"");
    var q=(rawLabel.match(/(2160|1440|1080|720|480|360|240|144)p?/i)||[])[1];
    var quality=q?q+"p":"Auto";
    var candidate={name:prefix+" - "+rawLabel+qualitySuffix,title:prefix+" - "+rawLabel+qualitySuffix,url:file,quality:quality,type:"mp4",provider:AST_ID,language:language||"multi",headers:headers,subtitles:[],anilistId:String(id),episodeNumber:Number(ep)};
    if(rawLabel==="auto")auto.push(candidate);else out.push(candidate);
  }
  out.sort(function(a,b){return Number((b.quality.match(/\d+/)||[])[0]||0)-Number((a.quality.match(/\d+/)||[])[0]||0);});
  return out.concat(auto);
 }catch(error){console.log("[AnimeXin] Vidstreaming extractor failed: "+String(error&&error.message||error));return[];}
}
async function astResolveEmbed(embedUrl,label,id,ep,pageUrl,language){
 var host=String(embedUrl||"").toLowerCase(),ext=globalThis.RAWAnimeExtractors||{},options={provider:AST_ID,anilistId:String(id),episodeNumber:Number(ep),language:language||"multi",labelPrefix:label,pageHeaders:{"User-Agent":AST_USER_AGENT,"Referer":pageUrl||AST_BASE+"/"},log:function(m){console.log(m);}};
 if(host.indexOf("ok.ru")>=0&&ext.okru)return await ext.okru(embedUrl,options);
 if(host.indexOf("dood")>=0&&ext.dood)return await ext.dood(embedUrl,options);
  if(host.indexOf("vidstreaming")>=0)return await astVidstreaming(embedUrl,label,id,ep,language);
 var bridge=globalThis.RAW_HOST;
 if(bridge&&typeof bridge.resolveAnimeEmbed==="function"){
  var r=await bridge.resolveAnimeEmbed({capability:"raw.anime.webview-stream",version:1,provider:AST_ID,anilistId:String(id),episodeNumber:Number(ep),embedUrl:String(embedUrl),pageUrl:String(pageUrl||AST_BASE+"/"),headers:options.pageHeaders,timeoutMs:15000});
  if(!r||r.status!=="resolved"||String(r.anilistId)!==String(id)||Number(r.episodeNumber)!==Number(ep)||!Array.isArray(r.streams)){if(r&&r.status==="needs_user_action")console.log("[AnimeXin] native player requires user action");return[];}
  return r.streams.map(function(x){var p=String(x.protocol||"").toLowerCase(),u=String(x.url||"");if(!/^http:\/\/127\.0\.0\.1:\d+\/raw-anime\//i.test(u)||["hls","dash","mp4"].indexOf(p)<0)return null;return{name:label,title:label,url:u,quality:"Auto",type:p==="hls"?"m3u8":p==="dash"?"mpd":"mp4",provider:AST_ID,language:language||"multi",headers:{},subtitles:r.subtitles||[],anilistId:String(id),episodeNumber:Number(ep)};}).filter(Boolean);
 }
 return[];
}
async function getStreams(anilistId,mediaType,season,episode,extra){
 var c=Object.assign({},astCtx(),extra||{}),id=String(anilistId||c.anilistId||""),ep=Number(episode||c.episodeNumber||0),base=await astBaseGetStreams(anilistId,mediaType,season,episode,c),mapping=c.providerMappings&&c.providerMappings.animexin,embeds=[];
 if(mapping&&typeof mapping==="object"){if(mapping.embedUrl)embeds.push(mapping.embedUrl);if(Array.isArray(mapping.embeds))embeds=embeds.concat(mapping.embeds.map(function(x){return typeof x==="string"?x:x&&x.url;}).filter(Boolean));if(Array.isArray(mapping.hosters))embeds=embeds.concat(mapping.hosters.map(function(x){return typeof x==="string"?x:x&&x.url;}).filter(Boolean));}
 var seen={};base.forEach(function(x){if(x&&x.url)seen[x.url]=true;});var label=String(c.title||"AnimeXin")+" - Episode "+ep,extraOut=[];
 for(var i=0;i<embeds.length;i++){var found=await astResolveEmbed(embeds[i],label,id,ep,c.pageUrl||AST_BASE+"/",c.preferredAudio||"multi");for(var j=0;j<found.length;j++)if(!seen[found[j].url]){seen[found[j].url]=true;extraOut.push(found[j]);}}
 return base.concat(extraOut);
}

if(typeof globalThis!=="undefined")globalThis.getStreams=getStreams;
if(typeof module!=="undefined"&&module.exports)module.exports={getStreams:getStreams,inspectPlaylist:astInspectPlaylist,resolveEmbed:astResolveEmbed,vidstreaming:astVidstreaming,cryptoHandler:astCryptoHandler};
