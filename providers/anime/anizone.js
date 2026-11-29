/* AniZone — Kotlin Alpine/Livewire source contract.
 * Initial SSR anime/episode data is parsed locally. Default episode player
 * resolution uses RAW's native WebView with exact AniList ID and episode binding.
 * Non-default Livewire server selection stays explicitly unclaimed.
 */
var AZ_ID="anizone",AZ_BASE="https://anizone.to",AZ_UA="Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
var AZ_QUEUE=Promise.resolve(),AZ_LAST=0;
function azSchedule(){var p=AZ_QUEUE.then(async function(){var wait=334-(Date.now()-AZ_LAST);if(wait>0)await new Promise(function(r){setTimeout(r,wait);});AZ_LAST=Date.now();});AZ_QUEUE=p.catch(function(){});return p;}
async function azFetch(url,headers){await azSchedule();var r=await fetch(url,{headers:Object.assign({"User-Agent":AZ_UA,"Accept":"text/html,application/json,*/*","Referer":AZ_BASE+"/"},headers||{})});if(!r||!r.ok)throw new Error("AniZone HTTP "+(r?r.status:"network"));return r;}
async function azMeta(id,c){var t=[].concat(c.title||[],c.titles||[],c.aliases||[]).map(function(x){return typeof x==="string"?x:(x&&(x.english||x.romaji||x.native))||"";}).filter(Boolean);if(t.length)return{titles:t};var j=await(await fetch("https://graphql.anilist.co",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({query:"query($id:Int){Media(id:$id,type:ANIME){id title{english romaji native userPreferred} synonyms}}",variables:{id:Number(id)}})})).json(),m=j&&j.data&&j.data.Media;if(!m||String(m.id)!==String(id))throw new Error("AniList mismatch");return{titles:[m.title.english,m.title.romaji,m.title.native,m.title.userPreferred].concat(m.synonyms||[]).filter(Boolean)};}
function azNorm(s){return String(s||"").toLowerCase().normalize("NFKC").replace(/[^a-z0-9]+/g," ").trim();}
function azText(s){return String(s||"").replace(/<[^>]*>/g," ").replace(/&amp;/g,"&").replace(/&quot;/g,'"').replace(/&#39;|&apos;/g,"'").replace(/\s+/g," ").trim();}
async function azFind(meta,c){var m=c.providerMappings&&c.providerMappings.anizone,v=typeof m==="object"?(m.url||m.slug):m;if(v)return new URL(String(v),AZ_BASE).toString();var html=await(await azFetch(AZ_BASE+"/anime?search="+encodeURIComponent(meta.titles[0]||"")+"&sort=title-asc")).text(),links=html.match(/<a\b[^>]*href=["'][^"']*\/anime\/[^"']+["'][^>]*>[\s\S]*?<\/a>/gi)||[],hits=[];for(var i=0;i<links.length;i++){var href=(links[i].match(/href=["']([^"']+)["']/i)||[])[1]||"",title=(links[i].match(/(?:x-text=["'][^"']*AnimeTitle[^"']*["'][^>]*>|title=["'])([\s\S]*?)(?:<\/span>|["'])/i)||[])[1]||links[i].replace(/<[^>]+>/g," ");if(href&&meta.titles.some(function(t){return azNorm(t)===azNorm(azText(title));}))hits.push(new URL(href,AZ_BASE).toString());}hits=Array.from(new Set(hits));return hits.length===1?hits[0]:"";}
function azUnescapeXData(raw){
 return String(raw||"")
  .replace(/\\u0022/gi,'"')
  .replace(/\\u0026/gi,"&")
  .replace(/\\x([0-9a-f]{2})/gi,function(_,h){return String.fromCharCode(parseInt(h,16));})
  .replace(/\\'/g,"'")
  .replace(/\\\//g,"/")
  .replace(/\\\\/g,"\\")
  .replace(/\\&/g,"&")
  .replace(/\\0/g,"\\u0000");
}
function azDecodeXData(xData,property){
 var pattern=new RegExp(property+"\\s*:\\s*JSON\\.parse\\(\\s*(['\"])([\\s\\S]*?)\\1\\s*\\)"),match=pattern.exec(String(xData||""));
 if(!match)return null;
 var raw=azUnescapeXData(match[2]);
 try{return JSON.parse(raw);}catch(_){return null;}
}
function azSnapshot(html){
 var m=String(html||"").match(/wire:snapshot=["']([^"']+)["']/i);
 return m?m[1].replace(/&quot;/g,'"'):"";
}
function azCsrf(html){
 var m=String(html||"").match(/<script\\b[^>]*data-csrf=["']([^"']+)["'][^>]*>/i);
 return m?m[1]:"";
}
function azXData(html,property){
 var tags=String(html||"").match(/<[^>]*x-data=["'][^"']*["'][^>]*>/gi)||[];
 for(var i=0;i<tags.length;i++){
  if(tags[i].indexOf(property)<0)continue;
  var m=tags[i].match(/x-data=["']([^"']*)["']/i);
  if(m)return m[1];
 }
 return "";
}
function azEpisodeItems(html){
 var x=azXData(html,"items"),items=azDecodeXData(x,"items");
 if(!Array.isArray(items))return[];
 return items.map(function(item){
  if(!item||!item.url)return null;
  var slug=String(item.slug||item.episode_number||item.episodeNumber||"");
  var n=Number(slug)||azEpisodeNumber(slug)||Number(item.episode_number||0);
  if(!(n>0))return null;
  var titleMap=item.title_list||item.titleList||{};
  return {url:new URL(String(item.url).replace(/\\\\\//g,"/"),AZ_BASE).toString(),number:n,title:titleMap["1"]||titleMap["5"]||item.title||""};
 }).filter(Boolean);
}
async function azLivewireRequest(state,episodeUrl,calls){
 if(!state.snapshot||!state.token)throw new Error("AniZone Livewire snapshot/CSRF state missing");
 var payload={token:state.token,components:[{snapshot:state.snapshot,updates:{},calls:calls}]};
 var response=await azFetch(AZ_BASE+"/livewire/update",{
  "Accept":"*/*","Content-Type":"application/json","X-Livewire":"","Origin":AZ_BASE,"Referer":episodeUrl,
  "X-Requested-With":"XMLHttpRequest"
 });
 // azFetch is GET-only by default; this call is replaced below with a native POST request.
 return response;
}
async function azPostLivewire(state,episodeUrl,calls){
 await azSchedule();
 if(!state.snapshot||!state.token)throw new Error("AniZone Livewire snapshot/CSRF state missing");
 var response=await fetch(AZ_BASE+"/livewire/update",{
  method:"POST",
  headers:{"User-Agent":AZ_UA,"Accept":"*/*","Content-Type":"application/json","X-Livewire":"","Origin":AZ_BASE,"Referer":episodeUrl},
  body:JSON.stringify({token:state.token,components:[{snapshot:state.snapshot,updates:{},calls:calls}]})
 });
 if(!response||!response.ok)throw new Error("AniZone Livewire HTTP "+(response?response.status:"network"));
 var data=await response.json(),component=data&&data.components&&data.components[0];
 if(!component)throw new Error("AniZone Livewire component missing");
 state.snapshot=String(component.snapshot||state.snapshot).replace(/\\\\\\"/g,'"');
 var effects=component.effects||{},html=String(effects.html||"").replace(/\\\\\\"/g,'"').replace(/\\\\n/g,"");
 var dispatches=effects.dispatches||[],loaded=dispatches.find(function(x){return x&&x.name==="items-loaded";});
 return {html:html,items:loaded&&Array.isArray(loaded.params&&loaded.params.items)?loaded.params.items:null,cursor:loaded&&loaded.params?String(loaded.params.nextCursor||""):"",hasMore:!!(loaded&&loaded.params&&loaded.params.hasMore)};
}
function azServerButtons(html){
 var tags=String(html||"").match(/<button\b[^>]*wire:click=["'][^"']*setVideo[^"']*["'][^>]*>[\s\S]*?<\/button>/gi)||[];
 return tags.map(function(tag){
  var action=(tag.match(/wire:click=["']([^"']+)["']/i)||[])[1]||"",id=(action.match(/setVideo\(['"]?(\d+)['"]?\)/i)||[])[1];
  if(!id)return null;
  var disabled=/\sdisabled(?:\s|=|>)/i.test(tag),label=azText(tag);
  return{id:String(id),disabled:disabled,label:label||("Server "+id)};
 }).filter(Boolean);
}
function azVidstack(html){
 var tags=String(html||"").match(/<[^>]*x-data=["'][^"']*vidstackPlayer[^"']*["'][^>]*>/gi)||[];
 for(var i=0;i<tags.length;i++){
  var x=(tags[i].match(/x-data=["']([^"']*)["']/i)||[])[1]||"",m=/JSON\.parse\('((?:[^'\\]|\\.)*)'\)/.exec(x);
  if(!m)continue;
  try{return JSON.parse(azUnescapeXData(m[1]));}catch(_){}
 }
 return null;
}
function azVideoData(html){
 var config=azVidstack(html),media=config&&config.src||((String(html||"").match(/<media-player\b[^>]*src=["']([^"']+)["']/i)||[])[1]||"");
 var subtitles=[];
 if(config&&Array.isArray(config.subtitles)){
  subtitles=config.subtitles.map(function(x){return x&&x.file?{url:String(x.file).replace(/\\\//g,"/"),lang:x.title||"Subtitle"}:null;}).filter(Boolean);
 }else{
  var tracks=String(html||"").match(/<track\b[^>]*kind=["']subtitles["'][^>]*>/gi)||[];
  subtitles=tracks.map(function(x){var u=(x.match(/src=["']([^"']+)["']/i)||[])[1]||"",lang=(x.match(/label=["']([^"']+)["']/i)||[])[1]||"Subtitle";return u?{url:u.replace(/\\\//g,"/"),lang:lang}:null;}).filter(Boolean);
 }
 return{url:media,subtitles:subtitles};
}
function azOwnedLocal(url){return /^http:\/\/127\.0\.0\.1:\d+\/raw-anime\/[a-f0-9]{32}(?:\/dash\/[a-f0-9]{32})?\?/i.test(String(url||""));}
function azProxyTrack(track,headers){
 var host=globalThis.RAW_HOST;if(!host||typeof host.createAnimeMediaProxy!=="function")return null;
 var url=String(track&&track.url||"");if(!/^https:\/\//i.test(url))return null;
 try{var local=String(host.createAnimeMediaProxy({url:url,headers:headers,options:{}})||"");if(!azOwnedLocal(local))return null;return{url:local,lang:track.lang||"Subtitle",format:/\.ass(?:$|[?#])/i.test(url)?"ass":"vtt"};}catch(_){return null;}
}
async function azMediaCandidates(media,label,id,ep,episodeUrl,language){
 var url=String(media&&media.url||"");if(!/^https:\/\//i.test(url))return[];
 var headers={"User-Agent":AZ_UA,"Referer":episodeUrl},subs=(media.subtitles||[]).map(function(x){return azProxyTrack(x,headers);}).filter(Boolean);
 if(/\.m3u8(?:$|[?#])/i.test(url)){
  var res=await azFetch(url,headers),body=await res.text();if(body.indexOf("#EXTM3U")<0)return[];
  var host=globalThis.RAW_HOST;if(!host||typeof host.createAnimeMediaProxy!=="function")return[];
  var local=String(host.createAnimeMediaProxy({url:url,headers:headers,options:{rewriteManifests:true}})||"");
  if(!azOwnedLocal(local))return[];
  return[{name:label,title:label,url:local,quality:"Auto",type:"m3u8",provider:AZ_ID,language:language||"multi",headers:{},subtitles:subs,anilistId:String(id),episodeNumber:Number(ep)}];
 }
 if(/\.mpd(?:$|[?#])/i.test(url)){
  var host2=globalThis.RAW_HOST;if(!host2||typeof host2.createAnimeMediaProxy!=="function")return[];
  var dash=String(host2.createAnimeMediaProxy({url:url,headers:headers,options:{rewriteDashManifest:true}})||"");
  if(!azOwnedLocal(dash))return[];
  return[{name:label,title:label,url:dash,quality:"Auto",type:"mpd",provider:AZ_ID,language:language||"multi",headers:{},subtitles:subs,anilistId:String(id),episodeNumber:Number(ep)}];
 }
 if(/\.(?:mp4|mkv|webm)(?:$|[?#])/i.test(url)){
  return[{name:label,title:label,url:url,quality:"Auto",type:/\.mp4(?:$|[?#])/i.test(url)?"mp4":"mp4",provider:AZ_ID,language:language||"multi",headers:headers,subtitles:subs,anilistId:String(id),episodeNumber:Number(ep)}];
 }
 return await azNativePage(url,label,id,ep,episodeUrl,language);
}
async function azResolveSelectedVideo(episodeUrl,initialHtml,state,button,id,ep,language){
 var html=initialHtml;
 if(button&&!button.disabled){
  var changed=await azPostLivewire(state,episodeUrl,[{path:"",method:"setVideo",params:[Number(button.id)||0]}]);
  html=changed.html;
 }
 var media=azVideoData(html),label="AniZone - Episode "+ep+(button&&button.label?" - "+button.label:"");
 if(media.url)return await azMediaCandidates(media,label,id,ep,episodeUrl,language);
 return await azNativePage(episodeUrl,label,id,ep,episodeUrl,language);
}
async function azNativePage(url,label,id,ep,pageUrl,language){var host=globalThis.RAW_HOST;if(!host||typeof host.resolveAnimeEmbed!=="function")return[];try{var r=await host.resolveAnimeEmbed({capability:"raw.anime.webview-stream",version:1,provider:AZ_ID,anilistId:String(id),episodeNumber:Number(ep),embedUrl:url,pageUrl:pageUrl,headers:{"User-Agent":AZ_UA,"Referer":pageUrl},timeoutMs:15000});if(!r||r.status!=="resolved"||String(r.anilistId)!==String(id)||Number(r.episodeNumber)!==Number(ep)||!Array.isArray(r.streams)){if(r&&r.status==="needs_user_action")console.log("[AniZone] player requires user action");return[];}var subs=(r.subtitles||[]).filter(function(s){return s&&/^http:\/\/127\.0\.0\.1:\d+\/raw-anime\//i.test(String(s.url||""));});return r.streams.map(function(s){var p=String(s.protocol||"").toLowerCase(),u=String(s.url||"");if(!/^http:\/\/127\.0\.0\.1:\d+\/raw-anime\//i.test(u)||["hls","dash","mp4"].indexOf(p)<0)return null;return{name:label,title:label,url:u,quality:"Auto",type:p==="hls"?"m3u8":p==="dash"?"mpd":"mp4",provider:AZ_ID,language:language||"multi",headers:{},subtitles:subs,anilistId:String(id),episodeNumber:Number(ep)};}).filter(Boolean);}catch(e){console.log("[AniZone] native player resolution: "+String(e&&e.message||e));return[];}}
async function getStreams(anilistId,mediaType,season,episode,extra){
 try{
  var c=Object.assign({},globalThis.__CALL_ARGS__||{},extra||{}),id=String(anilistId||c.anilistId||""),ep=Number(episode||c.episodeNumber||0);
  if(mediaType!=="anime"||!/^[1-9]\d*$/.test(id)||!Number.isFinite(ep)||ep<=0)return[];
  var meta=await azMeta(id,c),animeUrl=await azFind(meta,c);if(!animeUrl)return[];
  var found=await azEpisodeLinks(animeUrl),matches=found.episodes.filter(function(x){return Math.abs(x.number-ep)<0.0001;});
  if(matches.length!==1)return[];
  var episodeUrl=matches[0].url,episodeResponse=await azFetch(episodeUrl,{"Referer":animeUrl}),episodeHtml=await episodeResponse.text();
  var state=found.state||{snapshot:"",token:""};
  state.snapshot=azSnapshot(episodeHtml)||state.snapshot;
  state.token=azCsrf(episodeHtml)||state.token;
  var buttons=azServerButtons(episodeHtml),selected=buttons.length?buttons:[{id:"0",disabled:true,label:"Default"}],out=[],seen={};
  for(var i=0;i<selected.length;i++){
   var candidates=await azResolveSelectedVideo(episodeUrl,episodeHtml,state,selected[i],id,ep,String(c.preferredAudio||"multi"));
   candidates.forEach(function(item){if(item&&!seen[item.url]){seen[item.url]=true;out.push(item);}});
  }
  return out;
 }catch(e){console.log("[AniZone] "+String(e&&e.message||e));return[];}
}
if(typeof globalThis!=="undefined")globalThis.getStreams=getStreams;
if(typeof module!=="undefined"&&module.exports)module.exports={getStreams:getStreams,decodeXData:azDecodeXData,episodeLinks:azEpisodeLinks,postLivewire:azPostLivewire};
