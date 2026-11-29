/* AniZone — QuickJS port of the Kotlin Livewire source/video flow.
 * Livewire calls are rate-limited and keep the page snapshot/CSRF token.
 */
var AZ_ID="anizone",AZ_BASE="https://anizone.to",AZ_UA="Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/131.0.0.0 Mobile Safari/537.36";
var azQueue=Promise.resolve(),azLast=0;
function azCtx(){return(globalThis&&globalThis.__CALL_ARGS__)||{};}
function azNorm(s){return String(s||"").normalize?String(s||"").normalize("NFKD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim():String(s||"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim();}
function azAliases(c){return[c.title,c.englishTitle,c.romajiTitle,c.nativeTitle].concat(c.titles||[]).map(azNorm).filter(Boolean).filter((x,i,a)=>a.indexOf(x)===i);}
async function azPace(){var p=azQueue.then(async function(){var wait=334-(Date.now()-azLast);if(wait>0)await new Promise(r=>setTimeout(r,wait));azLast=Date.now();});azQueue=p.catch(()=>{});return p;}
async function azFetch(url,init,ms){await azPace();var timer;var r=await Promise.race([fetch(url,init||{headers:{"User-Agent":AZ_UA,"Referer":AZ_BASE+"/"}}),new Promise((_,rej)=>{timer=setTimeout(()=>rej(new Error("AniZone timeout")),ms||12000);})]).finally(()=>clearTimeout(timer));if(!r||!r.ok)throw new Error("AniZone HTTP "+(r?r.status:"network"));return r;}
function azAbs(u,b){try{return new URL(u,b).toString();}catch(_){return"";}}
function azText(s){return String(s||"").replace(/<script[\s\S]*?<\/script>/gi," ").replace(/<style[\s\S]*?<\/style>/gi," ").replace(/<[^>]+>/g," ").replace(/&amp;/g,"&").replace(/&quot;/g,'"').replace(/&#39;/g,"'").replace(/\s+/g," ").trim();}
function azUnescapeJson(s){return String(s||"").replace(/&quot;/g,'"').replace(/&#34;/g,'"').replace(/\\u0022/g,'"').replace(/\\u0026/g,"&").replace(/\\'/g,"'").replace(/\\\"/g,'"').replace(/\\\//g,"/").replace(/\\\\/g,"\\").replace(/\\n/g,"");}
function azJsonArg(xData,key){var re=/([A-Za-z0-9_]+)\s*:\s*JSON\.parse\('((?:[^'\\]|\\.)*)'\)/g,m;while((m=re.exec(xData))!==null){if(m[1]===key){try{return JSON.parse(azUnescapeJson(m[2]));}catch(_){return null;}}}return null;}
function azProxy(url,headers,options){var host=globalThis&&globalThis.RAW_HOST;if(!host||typeof host.createAnimeMediaProxy!=="function")throw new Error("RAW native anime media proxy unavailable");var local=String(host.createAnimeMediaProxy({url:url,headers:headers||{},options:options||{rewriteManifests:true}})||"");if(!/^http:\/\/127\.0\.0\.1:\d+\/raw-anime\/[a-f0-9]{32}\?u=/i.test(local))throw new Error("AniZone proxy rejected URL");return local;}
function azQuality(h){var n=Number(h||0);return n>=2160?"2160p":n>=1440?"1440p":n>=1080?"1080p":n>=720?"720p":n>=480?"480p":n>=360?"360p":n>=240?"240p":n>=144?"144p":"Auto";}
function azSubs(list,referer){var host=globalThis&&globalThis.RAW_HOST;return(list||[]).map(function(x){var u=azAbs(String(x.file||x.url||"").replace(/\\\//g,"/"),referer);if(!/^https:\/\//i.test(u))return null;try{return{url:azProxy(u,{"User-Agent":AZ_UA,"Referer":referer},{}),lang:x.title||x.label||x.lang||"Subtitle",format:/\.ass(?:$|[?#])/i.test(u)?"ass":"vtt"};}catch(_){return null;}}).filter(Boolean);}
async function azHls(url,label,subtitles,id,ep){
 var headers={"User-Agent":AZ_UA,"Referer":AZ_BASE+"/"},body=await(await azFetch(url,{headers:headers},12000)).text();
 if(body.indexOf("#EXTM3U")<0)return[];
 function masterCandidate(){return{name:label,title:label,url:azProxy(url,headers,{rewriteManifests:true}),quality:"Auto",type:"m3u8",provider:AZ_ID,language:"multi",headers:{},subtitles:subtitles,anilistId:String(id),episodeNumber:Number(ep)};}
 if(/#EXT-X-MEDIA:TYPE=(?:AUDIO|SUBTITLES)/i.test(body))return[masterCandidate()];
 var ls=body.split(/\r?\n/),out=[];
 for(var i=0;i<ls.length;i++){
  if(!ls[i].startsWith("#EXT-X-STREAM-INF:"))continue;
  var h=(ls[i].match(/RESOLUTION=\d+x(\d+)/i)||[])[1],next="";
  for(var j=i+1;j<ls.length;j++){var line=ls[j].trim();if(line&&line[0]!=="#"){next=line;break;}}
  if(next){var variant=azAbs(next,url),quality=azQuality(h);out.push({name:label+" - "+quality,title:label+" - "+quality,url:azProxy(variant,headers,{rewriteManifests:true}),quality:quality,type:"m3u8",provider:AZ_ID,language:"multi",headers:{},subtitles:subtitles,anilistId:String(id),episodeNumber:Number(ep)});}
 }
 return out.length?out:[masterCandidate()];
}
function azFindTitle(html,aliases){var tags=Array.from(String(html||"").matchAll(/<a\b[^>]*href=["']([^"']*\/anime\/[^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)),hits=[];for(var i=0;i<tags.length;i++){var a=tags[i][1],block=tags[i][0],xData=(block.match(/x-data="([^"]+)"/i)||block.match(/x-data='([^']+)'/i)||[])[1]||"",dict=azJsonArg(xData,"animeDict")||{},slug=(xData.match(/anmSlug:\s*['"]([^'"]+)['"]/i)||[])[1],titles=dict[slug]||{},title=titles["1"]||titles["5"]||azText((block.match(/<span[^>]*x-text[^>]*>([\s\S]*?)<\/span>/i)||[])[1]||block);if(aliases.indexOf(azNorm(title))>=0)hits.push(azAbs(a,AZ_BASE));}return hits.length===1?hits[0]:"";}
function azRawJsonArg(xData,key){
 var re=new RegExp("([A-Za-z0-9_]+)\\s*:\\s*JSON\\.parse\\('((?:[^'\\\\]|\\\\.)*)'\\)","g"),m;
 while((m=re.exec(String(xData||"")))!==null)if(m[1]===key)return m[2];
 return null;
}
function azSplitTopLevelObjects(raw){
 var body=String(raw||"").trim().replace(/^\[/,"").replace(/\]$/,""),chunks=[],depth=0,start=-1;
 for(var i=0;i<body.length;i++){
  if(body[i]==="{"){if(depth===0)start=i;depth++;}
  else if(body[i]==="}"){depth--;if(depth===0&&start!==-1){chunks.push(body.slice(start,i+1));start=-1;}}
 }
 return chunks;
}
function azDecodeJsonList(xData,key,stripFields){
 var raw=azRawJsonArg(xData,key);if(raw==null)return[];
 return azSplitTopLevelObjects(raw).map(function(item){
  var cleaned=String(item);
  (stripFields||[]).forEach(function(field){
   var re=new RegExp("(\\\\u0022"+field+"\\\\u0022:\\\\u0022).*?(\\\\u0022,\\\\u0022|\\\\u0022\\\\})","g");
   cleaned=cleaned.replace(re,"$1$2");
  });
  cleaned=azUnescapeJson(cleaned)
   .replace(/\\&/g,"&").replace(/\\'/g,"'").replace(/\\0/g,"\\u0000")
   .replace(/\\x([0-9a-f]{2})/gi,function(_,h){return "\\u00"+h.toLowerCase();})
   .replace(/\\(?!["\\/bfnrtu])/g,"");
  try{return JSON.parse(cleaned);}catch(_){return null;}
 }).filter(Boolean);
}
function azXDataFor(html,needle){
 var tags=String(html||"").match(/<[^>]*x-data=(["'])[\s\S]*?\1[^>]*>/gi)||[];
 for(var i=0;i<tags.length;i++){
  if(tags[i].toLowerCase().indexOf(String(needle||"").toLowerCase())<0)continue;
  var m=tags[i].match(/x-data=(["'])([\s\S]*?)\1/i);if(m)return m[2];
 }
 return "";
}
function azEpisodeItems(html,baseUrl){
 var x=azXDataFor(html,"items"),items=azDecodeJsonList(x,"items",["summary"]),out=[];
 for(var i=0;i<items.length;i++){
  var item=items[i]||{},slug=String(item.slug||""),number=Number(slug),rawUrl=String(item.url||"");
  if(!rawUrl||!Number.isFinite(number))continue;
  var clean=rawUrl.replace(/\\\//g,"/").replace(/^https?:\/\/[^/]+/i,"").replace(/^\/+/,"");
  var titles=item.title_list||{};
  out.push({slug:slug,number:number,url:azAbs("/"+clean,baseUrl),title:titles["1"]||titles["5"]||"",airDate:item.air_date||""});
 }
 return out;
}
function azSnapshot(html){var m=String(html||"").match(/wire:snapshot=["']([^"']+)["']/i);return m?m[1].replace(/&quot;/g,'"'):"";}
function azCsrf(html){var m=String(html||"").match(/<script\b[^>]*data-csrf=["']([^"']+)["'][^>]*>/i);return m?m[1]:"";}
function azLivewireDispatch(component){
 var dispatches=component&&component.effects&&component.effects.dispatches||[];
 return dispatches.find(function(x){return x&&x.name==="items-loaded";})||null;
}
async function azRefreshLivewireState(state,initialSlug,referer){
 var url=azAbs(initialSlug,AZ_BASE),page=await azFetch(url,{"User-Agent":AZ_UA,"Referer":referer||AZ_BASE+"/"},15000),html=await page.text();
 state.snapshot=azSnapshot(html);state.token=azCsrf(html);
 if(!state.snapshot||!state.token)throw new Error("AniZone failed to refresh Livewire snapshot/CSRF token");
}
async function azLivewireCall(state,initialSlug,referer,method,params){
 if(!state.snapshot||!state.token)await azRefreshLivewireState(state,initialSlug,referer);
 var payload={token:state.token,components:[{snapshot:state.snapshot,updates:{},calls:[{path:"",method:method,params:params||[]}]}]};
 async function send(){
  await azPace();
  return await fetch(AZ_BASE+"/livewire/update",{
   method:"POST",
   headers:{"User-Agent":AZ_UA,"Accept":"*/*","Content-Type":"application/json","X-Livewire":"","Origin":AZ_BASE,"Referer":referer||azAbs(initialSlug,AZ_BASE)},
   body:JSON.stringify(payload)
  });
 }
 var response=await send();
 if(response&&response.status===419){
  state.token="";state.snapshot="";
  await azRefreshLivewireState(state,initialSlug,referer);
  payload.token=state.token;payload.components[0].snapshot=state.snapshot;
  response=await send();
 }
 if(!response||!response.ok)throw new Error("AniZone Livewire HTTP "+(response?response.status:"network"));
 var data=await response.json(),component=data&&data.components&&data.components[0];
 if(!component)throw new Error("AniZone Livewire component missing");
 state.snapshot=String(component.snapshot||state.snapshot).replace(/\\\\"/g,'"');
 var html=String(component.effects&&component.effects.html||"").replace(/\\\\"/g,'"').replace(/\\n/g,"");
 var dispatch=azLivewireDispatch(component),paramsData=dispatch&&dispatch.params||{};
 return{html:html,items:Array.isArray(paramsData.items)?paramsData.items:null,cursor:String(paramsData.nextCursor||""),hasMore:!!paramsData.hasMore};
}
async function azEpisodeList(html,animeUrl){
 var state={snapshot:azSnapshot(html),token:azCsrf(html)},x=azXDataFor(html,"items"),items=azEpisodeItems(html,animeUrl),seen={};
 var hasMore=/div[^>]*x-intersect[^>]*loadMore/i.test(html),cursor=(x.match(/nextCursor\s*:\s*['"]([^'"]*)['"]/i)||[])[1]||"";
 items.forEach(function(item){seen[item.url]=true;});
 var iterations=0;
 while(hasMore&&cursor&&iterations++<50){
  var initialSlug=new URL(animeUrl).pathname+new URL(animeUrl).search;
  var page=await azLivewireCall(state,initialSlug,animeUrl,"loadPage",[cursor]),newItems=[];
  if(page.items){
   newItems=page.items.map(function(item){
    if(!item||!item.slug||!item.url)return null;
    return{slug:String(item.slug),number:Number(item.slug),url:azAbs(String(item.url).replace(/\\\//g,"/"),animeUrl),title:(item.title_list||{})["1"]||(item.title_list||{})["5"]||""};
   }).filter(Boolean);
  }else newItems=azEpisodeItems(page.html,animeUrl);
  newItems.forEach(function(item){if(item&&!seen[item.url]){seen[item.url]=true;items.push(item);}});
  hasMore=page.hasMore&&!!page.cursor&&page.cursor!==cursor;cursor=page.cursor;
 }
 return{items:items,state:state};
}
function azVidstack(html,base){var x=(String(html||"").match(/x-data="([^"]*vidstackPlayer[^"]*)"/i)||String(html||"").match(/x-data='([^']*vidstackPlayer[^']*)'/i)||[])[1]||"",m=x.match(/JSON\.parse\('((?:[^'\\]|\\.)*)'\)/);if(m){try{var d=JSON.parse(azUnescapeJson(m[1]));if(d.src)return{src:azAbs(d.src,base),subtitles:d.subtitles||[]};}catch(_){}}var src=(html.match(/<media-player[^>]+src=["']([^"']+)["']/i)||[])[1];if(src){var subs=[];var re=/<track\b[^>]*kind=["']subtitles["'][^>]*>/gi,t;while((t=re.exec(html))!==null){var tag=t[0],u=(tag.match(/src=["']([^"']+)["']/i)||[])[1],label=(tag.match(/label=["']([^"']+)["']/i)||[])[1];if(u)subs.push({file:azAbs(u,base),title:label||"Subtitle"});}return{src:azAbs(src,base),subtitles:subs};}return null;}
async function azVideoForPage(url,videoId,isDefault,label,id,ep){
 var headers={"User-Agent":AZ_UA,"Referer":url},page=await azFetch(url,{headers:headers},12000),html=await page.text();
 if(!isDefault){
  var state={snapshot:azSnapshot(html),token:azCsrf(html)};
  var live=await azLivewireCall(state,new URL(url).pathname,url,"setVideo",[Number(videoId)||0]);
  html=live.html;
 }
 var player=azVidstack(html,url);if(!player||!player.src)return[];
 var subs=azSubs(player.subtitles,url);return await azHls(player.src,label,subs,id,ep);
}
async function getStreams(anilistId,mediaType,season,episode,extra){
 try{
  var c=Object.assign({},azCtx(),extra||{}),id=String(anilistId||c.anilistId||""),ep=Number(episode||c.episodeNumber||0);
  if(mediaType!=="anime"||!/^[1-9]\d*$/.test(id)||!Number.isFinite(ep)||ep<=0)return[];
  if(c.anilistId&&String(c.anilistId)!==id)return[];
  var aliases=azAliases(c);if(!aliases.length)return[];
  var search=AZ_BASE+"/anime?search="+encodeURIComponent(aliases[0])+"&sort=title-asc";
  var searchHtml=await(await azFetch(search,{"User-Agent":AZ_UA,"Referer":AZ_BASE+"/"},15000)).text(),animeUrl=azFindTitle(searchHtml,aliases);
  if(!animeUrl)return[];
  var detail=await(await azFetch(animeUrl,{"User-Agent":AZ_UA,"Referer":AZ_BASE+"/"},15000)).text();
  var episodeState=await azEpisodeList(detail,animeUrl),epItem=episodeState.items.find(function(x){return Number(x.number)===ep;});
  if(!epItem||!epItem.url)return[];
  var epUrl=epItem.url,epHtml=await(await azFetch(epUrl,{"User-Agent":AZ_UA,"Referer":animeUrl},15000)).text();
  var buttons=Array.from(epHtml.matchAll(/<button\b[^>]*wire:click=["']([^"']*setVideo[^"']*)["'][^>]*>[\s\S]*?<\/button>/gi)),out=[];
  if(!buttons.length){var direct=azVidstack(epHtml,epUrl);if(direct&&direct.src)out=out.concat(await azHls(direct.src,"AniZone Episode "+ep,azSubs(direct.subtitles,epUrl),id,ep));return out;}
  for(var i=0;i<buttons.length;i++){
   var attr=buttons[i][1],videoId=(attr.match(/setVideo\(['"]?(\d+)/i)||[])[1]||"0",tag=buttons[i][0];
   var isDefault=/\sdisabled(?:\s|=|>)/i.test(tag),label=azText((tag.match(/<div[^>]*class=["'][^"']*text-lg[^"']*["'][^>]*>([\s\S]*?)<\/div>/i)||[])[1]||tag);
   try{out=out.concat(await azVideoForPage(epUrl,videoId,isDefault,label||"AniZone",id,ep));}
   catch(e){console.log("[AniZone] server "+videoId+": "+String(e&&e.message||e));}
  }
  return out;
 }catch(e){console.log("[AniZone] "+String(e&&e.message||e));return[];}
}
if(typeof globalThis!=="undefined")globalThis.getStreams=getStreams;
if(typeof module!=="undefined"&&module.exports)module.exports={getStreams:getStreams,decodeXData:azDecodeJsonList,episodeItems:azEpisodeItems,episodeList:azEpisodeList};
