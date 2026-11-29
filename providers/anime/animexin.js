/* AnimeXin — JSON API search/series seasons/HLS endpoint.
 * Returns direct playlists only. The source's local proxy rewrites and
 * decrypts encrypted segment keys; those proxy-only playlists fail closed.
 */
var AX_ID="animexin",AX_BASE="https://anime.uniquestream.net";
function axCtx(){return(globalThis&&globalThis.__CALL_ARGS__)||{};}
var AX_UA="Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";
async function axFetch(u){var t;var r=await Promise.race([fetch(u,{headers:{"Accept":"application/json","User-Agent":AX_UA,"Referer":AX_BASE+"/"}}),new Promise(function(_,j){t=setTimeout(function(){j(new Error("timeout"));},10000);})]).finally(function(){clearTimeout(t);});if(!r||!r.ok)throw new Error("HTTP "+(r?r.status:"network"));return r;}
function axNorm(s){return String(s||"").toLowerCase().normalize?String(s||"").toLowerCase().normalize("NFKC").replace(/[^a-z0-9]+/g," ").trim():String(s||"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim();}
function axAbs(u,b){try{return new URL(u,b||AX_BASE).toString();}catch(_){return u;}}
async function axMeta(id,c){var a=[].concat(c.title||[],c.titles||[],c.aliases||[]).map(function(x){return typeof x==="string"?x:x&&(x.english||x.romaji||x.native)||"";}).filter(Boolean);if(a.length)return{id:String(id),titles:a};var q="query($id:Int){Media(id:$id,type:ANIME){id title{english romaji native userPreferred} synonyms}}";var r=await(await fetch("https://graphql.anilist.co",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({query:q,variables:{id:Number(id)}})})).json();var m=r&&r.data&&r.data.Media;if(!m||String(m.id)!==String(id))throw new Error("AniList mismatch");return{id:String(m.id),titles:[m.title&&m.title.userPreferred,m.title&&m.title.english,m.title&&m.title.romaji,m.title&&m.title.native].concat(m.synonyms||[]).filter(Boolean)};}
async function axFind(meta,c){var map=c.providerMappings&&c.providerMappings.animexin;if(map){var v=typeof map==="object"?(map.contentId||map.id):map;if(v)return String(v);}var data=await(await axFetch(AX_BASE+"/api/v1/search?query="+encodeURIComponent(meta.titles[0]||"")+"&page=1&limit=24")).json(),all=(data.series||[]).concat(data.movies||[]),hits=all.filter(function(x){return meta.titles.some(function(t){return axNorm(t)===axNorm(x.title);});});var ids=Array.from(new Set(hits.map(function(x){return String(x.content_id||"");}).filter(Boolean)));return ids.length===1?ids[0]:"";}
function axQ(h){var n=Number(h||0);return n>=2160?"2160p":n>=1440?"1440p":n>=1080?"1080p":n>=720?"720p":n>=480?"480p":n>=360?"360p":n>=240?"240p":n>=144?"144p":"Auto";}
function axLocaleName(locale){var key=String(locale||"").toLowerCase();var labels={"ja-jp":"Japanese (RAW)","en-us":"English","de-de":"German","fr-fr":"French","it-it":"Italian","es-es":"Spanish (Spain)","es-419":"Spanish (LATAM)","pt-br":"Portuguese (Brazil)","ru-ru":"Russian","ar-sa":"Arabic","hi-in":"Hindi","te-in":"Telugu","ta-in":"Tamil","th-th":"Thai","vi-vn":"Vietnamese","id-id":"Indonesian","ms-my":"Malay","zh-cn":"Chinese (Simplified)","zh-hk":"Chinese (Traditional)"};return labels[key]||String(locale||"Unknown");}
function axUriAttribute(line){var m=line.match(/\bURI=(?:"([^"]+)"|'([^']+)'|([^,\s]+))/i);return m?(m[1]||m[2]||m[3]||""):"";}
function axHasNativeKeyDependency(body){var lines=String(body||"").split(/\r?\n/);for(var i=0;i<lines.length;i++){if(!/^#EXT-X-(?:SESSION-)?KEY:/i.test(lines[i]))continue;var method=(lines[i].match(/\bMETHOD=([^,]+)/i)||[])[1]||"";if(String(method).toUpperCase()==="NONE")continue;var uri=axUriAttribute(lines[i]);if(!uri||!/^data:/i.test(uri))return true;}return false;}
async function axFetchPlaylist(url){var t;var res=await Promise.race([fetch(url,{headers:{"Accept":"application/vnd.apple.mpegurl,application/x-mpegURL,*/*","User-Agent":AX_UA,"Referer":AX_BASE+"/"}}),new Promise(function(_,reject){t=setTimeout(function(){reject(new Error("AnimeXin playlist timeout"));},10000);})]).finally(function(){clearTimeout(t);});if(!res||!res.ok)throw new Error("AnimeXin playlist HTTP "+(res?res.status:"network"));return await res.text();}
async function axInspectPlaylist(url,depth,visited){if(depth>4)return{ok:false};if(visited[url])return{ok:true,cycle:true,variants:[],audio:false};visited[url]=true;var body;try{body=await axFetchPlaylist(url);}catch(e){console.log("[AnimeXin] playlist unavailable: "+String(e&&e.message||e));return{ok:false};}if(body.indexOf("#EXTM3U")<0||axHasNativeKeyDependency(body))return{ok:false};var lines=body.split(/\r?\n/),variants=[],audio=false,hasVariant=false;
for(var i=0;i<lines.length;i++){var line=lines[i].trim();if(line.indexOf("#EXT-X-STREAM-INF:")===0){hasVariant=true;var height=(line.match(/RESOLUTION=\d+x(\d+)/i)||[])[1]||"",next="";for(var j=i+1;j<lines.length;j++){var value=lines[j].trim();if(value&&value.charAt(0)!=="#"){next=value;break;}}if(!next)return{ok:false};var childUrl=axAbs(next,url),child=await axInspectPlaylist(childUrl,depth+1,visited);if(!child.ok)return{ok:false};if(child.audio){audio=true;}else if(child.variants&&child.variants.length){child.variants.forEach(function(v){variants.push({url:v.url,quality:v.quality&&v.quality!=="Auto"?v.quality:axQ(height),audio:!!v.audio});});}else{variants.push({url:childUrl,quality:axQ(height),audio:false});}}
if(/^#EXT-X-MEDIA:/i.test(line)&&/\bTYPE=(?:AUDIO|SUBTITLES)\b/i.test(line)){var audioUri=axUriAttribute(line);if(audioUri){audio=true;var audioUrl=axAbs(audioUri,url),audioInfo=await axInspectPlaylist(audioUrl,depth+1,visited);if(!audioInfo.ok)return{ok:false};}}}
if(hasVariant&&audio)return{ok:true,master:true,audio:true,variants:[]};if(hasVariant)return{ok:true,master:true,audio:false,variants:variants};return{ok:true,master:false,audio:false,variants:[]};}
function axLocaleName(locale){var key=String(locale||"").toLowerCase();var labels={"ja-jp":"Japanese (RAW)","en-us":"English","de-de":"German","fr-fr":"French","it-it":"Italian","es-es":"Spanish (Spain)","es-419":"Spanish (LATAM)","pt-br":"Portuguese (Brazil)","ru-ru":"Russian","ar-sa":"Arabic","hi-in":"Hindi","te-in":"Telugu","ta-in":"Tamil","th-th":"Thai","vi-vn":"Vietnamese","id-id":"Indonesian","ms-my":"Malay","zh-cn":"Chinese (Simplified)","zh-hk":"Chinese (Traditional)"};return labels[key]||String(locale||"Unknown");}
function axProxy(url,headers,options){
 var host=globalThis&&globalThis.RAW_HOST;
 if(!host||typeof host.createAnimeMediaProxy!=="function")throw new Error("RAW native AnimeXin media proxy unavailable");
 var local=String(host.createAnimeMediaProxy({url:url,headers:headers||{},options:options||{}})||"");
 if(!/^http:\/\/127\.0\.0\.1:\d+\/raw-anime\/[a-f0-9]{32}\?u=/i.test(local))throw new Error("AnimeXin media proxy rejected URL");
 return local;
}
async function axResolveEmbed(url,label,lang,id,ep,pageUrl,headers){
 var host=globalThis&&globalThis.RAW_HOST;
 if(!host||typeof host.resolveAnimeEmbed!=="function")return[];
 try{
  var result=await host.resolveAnimeEmbed({capability:"raw.anime.webview-stream",version:1,provider:AX_ID,anilistId:String(id),episodeNumber:Number(ep),embedUrl:String(url),pageUrl:String(pageUrl||AX_BASE+"/"),headers:headers||{"User-Agent":AX_UA,"Referer":pageUrl||AX_BASE+"/"},timeoutMs:15000});
  if(!result||result.status!=="resolved"||String(result.anilistId)!==String(id)||Number(result.episodeNumber)!==Number(ep)||!Array.isArray(result.streams))return[];
  var subtitles=(result.subtitles||[]).filter(function(x){return x&&/^http:\/\/127\.0\.0\.1:\d+\/raw-anime\/[a-f0-9]{32}\?u=/i.test(String(x.url||""));}).map(function(x){return{url:x.url,lang:x.lang||"Subtitle",format:x.format||"vtt"};});
  return result.streams.map(function(x){var protocol=String(x.protocol||"").toLowerCase(),type=protocol==="hls"?"m3u8":protocol==="dash"?"mpd":protocol==="mp4"?"mp4":"";var candidateUrl=String(x.url||"");if(!type||!/^http:\/\/127\.0\.0\.1:\d+\/raw-anime\/[a-f0-9]{32}(?:\/dash\/[a-f0-9]+)?\?/i.test(candidateUrl))return null;return{name:label,title:label,url:candidateUrl,quality:"Auto",type:type,provider:AX_ID,language:lang||"multi",headers:{},subtitles:subtitles,anilistId:String(id),episodeNumber:Number(ep)};}).filter(Boolean);
 }catch(error){console.log("[AnimeXin] native extractor failed: "+String(error&&error.message||error));return[];}
}
async function axHls(url,locale,id,ep,hardSubLocale,referer){
 if(!url||!/^https:\/\//i.test(url))return[];
 var info=await axInspectPlaylist(url,0,{});
 if(!info.ok)return[];
 var localeLabel=axLocaleName(locale),label=hardSubLocale?localeLabel+" [Hardsub: "+axLocaleName(hardSubLocale)+"]":localeLabel;
 var headers={"User-Agent":AX_UA,"Referer":referer||AX_BASE+"/"};
 function candidate(mediaUrl,quality){
  var local=axProxy(mediaUrl,headers,{rewriteManifests:true});
  return{name:label+(quality&&quality!=="Auto"?" - "+quality:""),title:label+(quality&&quality!=="Auto"?" - "+quality:""),url:local,quality:"Auto",type:"m3u8",provider:AX_ID,language:locale,headers:{},subtitles:[],anilistId:String(id),episodeNumber:Number(ep)};
 }
 if(info.audio)return[candidate(url,"Auto")];
 if(info.variants&&info.variants.length)return info.variants.map(function(v){return candidate(v.url,v.quality);});
 return[candidate(url,"Auto")];
}
function axBytes(b64){var raw=atob(String(b64||"").replace(/-/g,"+").replace(/_/g,"/"));var bytes=new Uint8Array(raw.length);for(var i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i);return bytes;}
function axB64(bytes){var raw="";for(var i=0;i<bytes.length;i++)raw+=String.fromCharCode(bytes[i]);return btoa(raw);}
async function axAes(data,iv,key,mode){
 if(typeof crypto==="undefined"||!crypto.subtle)throw new Error("WebCrypto AES-CBC unavailable");
 var keyBytes=new TextEncoder().encode(String(key)),ivBytes=new TextEncoder().encode(String(iv));
 if(ivBytes.length!==16||[16,24,32].indexOf(keyBytes.length)<0)throw new Error("Vidstreaming AES dimensions invalid");
 var imported=await crypto.subtle.importKey("raw",keyBytes,{name:"AES-CBC"},false,[mode]);
 var input=mode==="decrypt"?axBytes(data):new TextEncoder().encode(String(data));
 var output=await crypto.subtle[mode]({name:"AES-CBC",iv:ivBytes},imported,input);
 return mode==="decrypt"?new TextDecoder().decode(output):axB64(new Uint8Array(output));
}
async function axVidstream(url,label,locale,id,ep){
 var page=await axFetch(url,{headers:{"User-Agent":AX_UA,"Accept":"text/html,application/xhtml+xml,*/*","Referer":url}},12000),html=await page.text();
 var wrapper=(html.match(/<div[^>]*class=["'][^"']*wrapper[^"']*["'][^>]*>/i)||[])[0]||"";
 var body=(html.match(/<body[^>]*class=["'][^"']*["'][^>]*>/i)||[])[0]||"";
 var content=(html.match(/<div[^>]*class=["'][^"']*videocontent[^"']*["'][^>]*>/i)||[])[0]||"";
 var iv=(wrapper.match(/container-(\d+)/i)||[])[1]||"",secret=(body.match(/container-(\d+)/i)||[])[1]||"",decryptKey=(content.match(/videocontent-(\d+)/i)||[])[1]||"";
 var dataValue=(html.match(/<script\b[^>]*data-value=["']([^"']+)["']/i)||[])[1]||"";
 if(!iv||!secret||!decryptKey||!dataValue)throw new Error("Vidstreaming AES fields missing");
 var params=(await axAes(dataValue,iv,secret,"decrypt")).split("&").slice(1).join("&");
 var parsed=new URL(url),sourceId=parsed.searchParams.get("id");if(!sourceId)throw new Error("Vidstreaming source ID missing");
 var encryptedId=await axAes(sourceId,iv,secret,"encrypt"),ajaxUrl=parsed.origin+"/encrypt-ajax.php?id="+encodeURIComponent(encryptedId)+"&"+params+"&alias="+encodeURIComponent(sourceId);
 var response=await axFetch(ajaxUrl,{headers:{"User-Agent":AX_UA,"Referer":url,"X-Requested-With":"XMLHttpRequest","Accept":"application/json"}},12000);
 var payload=await response.json();if(!payload||typeof payload.data!=="string")throw new Error("Vidstreaming encrypted source payload missing");
 var decoded=JSON.parse(await axAes(payload.data,iv,decryptKey,"decrypt")),sources=decoded.source||[],out=[];
 if(!Array.isArray(sources)||!sources.length)return[];
 var headers={"User-Agent":AX_UA,"Referer":url};
 if(sources.length===1&&String(sources[0].type||"").toLowerCase()==="hls")return await axHls(sources[0].file,locale,id,ep,"",url);
 for(var i=0;i<sources.length;i++){
  var source=sources[i]||{},file=String(source.file||""),qualityLabel=String(source.label||"Auto").replace(/\s+/g,"");
  if(!/^https:\/\//i.test(file))continue;
  var type=/\.m3u8(?:$|[?#])/i.test(file)?"m3u8":/\.mpd(?:$|[?#])/i.test(file)?"mpd":"mp4";
  if(type==="m3u8"){out=out.concat(await axHls(file,locale,id,ep,"",url));continue;}
  var options=type==="mpd"?{rewriteDashManifest:true}:{};
  out.push({name:label+" - "+qualityLabel,title:label+" - "+qualityLabel,url:axProxy(file,headers,options),quality:axQ(qualityLabel.match(/\d+/)?.[0]),type:type,provider:AX_ID,language:locale,headers:{},subtitles:[],anilistId:String(id),episodeNumber:Number(ep)});
 }
 return out;
}
async function axResolveVideo(url,label,locale,id,ep,pageUrl){
 var raw=String(url||"");if(!/^https:\/\//i.test(raw))return[];
 var host="";try{host=new URL(raw).hostname.toLowerCase();}catch(_){return[];}
 if(host.indexOf("vidstreaming")>=0)return await axVidstream(raw,label,locale,id,ep);
 var extractors=globalThis.RAWAnimeExtractors||{},options={provider:AX_ID,anilistId:String(id),episodeNumber:Number(ep),language:locale,labelPrefix:label,pageHeaders:{"User-Agent":AX_UA,"Referer":pageUrl||AX_BASE+"/"},log:function(message){console.log(message);}};
 if(host.indexOf("ok.ru")>=0&&extractors.okru)return await extractors.okru(raw,options);
 if(host.indexOf("dailymotion")>=0&&extractors.dailymotion)return await extractors.dailymotion(raw,options);
 if(host.indexOf("dood")>=0&&extractors.dood)return await extractors.dood(raw,options);
 if(host.indexOf("gdriveplayer")>=0&&extractors.gdriveplayer)return await extractors.gdriveplayer(raw,options);
 if((host.indexOf("youtube.com")>=0||host.indexOf("youtu.be")>=0)&&extractors.youtube)return await extractors.youtube(raw,options);
 if(/\.m3u8(?:$|[?#])/i.test(raw))return await axHls(raw,locale,id,ep,"",pageUrl);
 return await axResolveEmbed(raw,label,locale,id,ep,pageUrl,options.pageHeaders);
}

async function getStreams(anilistId,mediaType,season,episode,extra){try{var c=Object.assign({},axCtx(),extra||{}),id=String(anilistId||c.anilistId||""),ep=Number(episode||c.episodeNumber||0);if(mediaType!=="anime"||!/^[1-9]\d*$/.test(id)||!Number.isFinite(ep)||ep<=0)return[];var meta=await axMeta(id,c),cid=await axFind(meta,c);if(!cid)return[];var details=await(await axFetch(AX_BASE+"/api/v1/series/"+cid)).json(),seasons=details.seasons||[],wantSeason=Number(season||c.season||0),matches=[];for(var s=0;s<seasons.length;s++){var sn=Number(seasons[s].season_number||s+1),sid=seasons[s].content_id;if(!sid||(wantSeason&&sn!==wantSeason))continue;var count=Number(seasons[s].episode_count||20),pages=Math.max(1,Math.ceil(count/20)),seasonItems=[];for(var pg=1;pg<=pages;pg++){var ed=await(await axFetch(AX_BASE+"/api/v1/season/"+sid+"/episodes?limit=20&page="+pg)).json(),pageItems=Array.isArray(ed)?ed:(ed.episodes||ed.items||[]);seasonItems=seasonItems.concat(pageItems);if(pageItems.length===0)break;}seasonItems.forEach(function(x){if(Math.abs(Number(x.episode_number)-ep)<0.0001&&x.content_id)matches.push({episode:x,season:sn});});}var uniqueMatches={},unique=[];matches.forEach(function(x){var key=String(x.episode.content_id);if(!uniqueMatches[key]){uniqueMatches[key]=true;unique.push(x);}});if(unique.length!==1){if(unique.length>1)console.log("[AnimeXin] ambiguous episode number "+ep+" across seasons; pass exact season to resolve safely");return[];}var selected=unique[0].episode;var media=await(await axFetch(AX_BASE+"/api/v1/episode/"+selected.content_id+"/media/hls/ja-JP")).json(),versions=media.versions&&media.versions.hls||[],all=[];if(media.hls)all.push(media.hls);all=all.concat(versions);var pref=String(c.preferredAudio||"sub").toLowerCase();function audioRank(item){var locale=String(item.locale||"").toLowerCase();if(pref==="dub"||pref==="en"||pref==="en-us"||pref==="english")return locale.indexOf("en")===0?0:1;if(pref==="hi"||pref==="hi-in"||pref==="hindi")return locale.indexOf("hi")===0?0:1;if(pref==="ja"||pref==="ja-jp"||pref==="sub"||pref==="japanese")return locale.indexOf("ja")===0?0:1;return locale.indexOf(pref)>=0?0:1;}all.sort(function(a,b){return audioRank(a)-audioRank(b);});var out=[],seenLocales={};for(var k=0;k<all.length;k++){var item=all[k]||{},locale=item.locale||"ja-JP",playlist=item.playlist||"",label=axLocaleName(locale);if(!playlist||seenLocales[label])continue;seenLocales[label]=true;var main=await axResolveVideo(axAbs(playlist,AX_BASE),String(c.title||"AnimeXin")+" - Episode "+ep+" - "+label,locale,id,ep,AX_BASE+"/");out=out.concat(main);var hardSubs=item.hard_subs||item.hardSubs||[];for(var h=0;h<hardSubs.length;h++){var sub=hardSubs[h]||{},subPlaylist=sub.playlist||"";if(!subPlaylist)continue;out=out.concat(await axResolveVideo(axAbs(subPlaylist,AX_BASE),String(c.title||"AnimeXin")+" - Episode "+ep,locale,id,ep,AX_BASE+"/"));}}var seen={};return out.filter(function(x){if(!x||seen[x.url])return false;seen[x.url]=1;return true;});}catch(e){console.log("[AnimeXin] "+String(e&&e.message||e));return[];}}
if(typeof globalThis!=="undefined")globalThis.getStreams=getStreams;
if(typeof module!=="undefined"&&module.exports)module.exports={getStreams:getStreams,inspectPlaylist:axInspectPlaylist,vidstreaming:axVidstream,resolveVideo:axResolveVideo};
