/* RAW AnimeOnsen anime provider.
 * Ported from src/.../animeonsen/AnimeOnsen.kt plus AOAPIInterceptor/SearchInterceptor.
 * No provider title is treated as an identity unless it is an exact unique alias match.
 */
var AO_ID = "animeonsen";
var AO_BASE = "https://animeonsen.xyz";
var AO_API = "https://api.animeonsen.xyz/v4";
var AO_SEARCH = "https://search.animeonsen.xyz";
var AO_UA = "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Mobile Safari/537.3";
var AO_CLIENT_ID = "f296be26-28b5-4358-b5a1-6259575e23b7";
var AO_CLIENT_SECRET = "349038c4157d0480784753841217270c3c5b35f4281eaee029de21cb04084235";

function aoCtx(){return (globalThis&&globalThis.__CALL_ARGS__)||{};}
function aoNorm(v){return String(v||"").normalize?String(v||"").normalize("NFKC").toLowerCase().replace(/[.,!?\u3000\\s\x27"()[\]{}:;|/\\_-]+/g," ").trim():String(v||"").toLowerCase().replace(/[.,!?\s\x27"()[\]{}:;|/\\_-]+/g," ").trim();}
function aoTitles(ctx){
 var values=[];
 [ctx.title].concat(Array.isArray(ctx.titles)?ctx.titles:[]).concat(Array.isArray(ctx.aliases)?ctx.aliases:[]).forEach(function(v){if(typeof v==="string"&&v.trim())values.push(v.trim());});
 var seen={};return values.filter(function(v){var k=aoNorm(v);if(!k||seen[k])return false;seen[k]=1;return true;});
}
function aoHeaders(extra){
 var h={"User-Agent":AO_UA,"Accept":"application/json, text/plain, */*","Accept-Language":"en-US,en;q=0.9","Origin":AO_BASE,"Referer":AO_BASE+"/"};
 Object.keys(extra||{}).forEach(function(k){h[k]=String(extra[k]);});return h;
}
async function aoFetch(url,options,timeout){
 var timer;var request=fetch(url,options||{});
 var response=await Promise.race([request,new Promise(function(_,reject){timer=setTimeout(function(){reject(new Error("AnimeOnsen request timeout"));},timeout||12000);})]).finally(function(){if(timer)clearTimeout(timer);});
 if(!response||!response.ok)throw new Error("AnimeOnsen HTTP "+(response?response.status:"network"));
 return response;
}
async function aoJson(url,options,timeout){return (await aoFetch(url,options,timeout)).json();}
async function aoToken(){
 var body="client_id="+encodeURIComponent(AO_CLIENT_ID)+"&client_secret="+encodeURIComponent(AO_CLIENT_SECRET)+"&grant_type=client_credentials";
 var data=await aoJson("https://auth.animeonsen.xyz/oauth/token",{method:"POST",headers:{"User-Agent":AO_UA,"Accept":"application/json","Origin":AO_BASE,"Referer":AO_BASE+"/","Content-Type":"application/x-www-form-urlencoded"},body:body},10000);
 if(!data||!data.access_token)throw new Error("AnimeOnsen access token missing");
 return String(data.access_token);
}
async function aoSearchToken(){
 var html=await(await aoFetch(AO_BASE+"/",{headers:{"User-Agent":AO_UA,"Accept":"text/html"}},10000)).text();
 var m=html.match(/<meta[^>]+name=["']ao-search-token["'][^>]+content=["']([^"']+)["']/i)||
       html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+name=["']ao-search-token["']/i);
 if(!m)throw new Error("AnimeOnsen search token missing");
 return m[1];
}
async function aoFindContent(ctx){
 var mapped=ctx.providerMappings&&ctx.providerMappings[AO_ID]&&ctx.providerMappings[AO_ID].contentId;
 if(mapped&&/^[A-Za-z0-9_-]+$/.test(String(mapped)))return String(mapped);
 var titles=aoTitles(ctx);if(!titles.length)throw new Error("AnimeOnsen requires an AniList title alias");
 var token=await aoSearchToken(), matches=[];
 for(var i=0;i<titles.length;i++){
  var data=await aoJson(AO_SEARCH+"/indexes/content/search",{method:"POST",headers:{"User-Agent":AO_UA,"Accept":"application/json","Content-Type":"application/json","Authorization":"Bearer "+token,"Origin":AO_BASE,"Referer":AO_BASE+"/"},body:JSON.stringify({q:titles[i],limit:50})},10000);
  (data&&Array.isArray(data.hits)?data.hits:[]).forEach(function(hit){
   var hitTitles=[hit.content_title,hit.content_title_en,hit.content_title_jp].filter(Boolean);
   if(hit.content_id&&hitTitles.some(function(t){return aoNorm(t)===aoNorm(titles[i]);}))matches.push(String(hit.content_id));
  });
 }
 var unique=Array.from(new Set(matches));
 if(unique.length!==1)throw new Error(unique.length?"AnimeOnsen title match is ambiguous":"AnimeOnsen title match not found");
 return unique[0];
}
function aoQuality(height){
 var n=Number(height||0);
 if(n>=2160)return "2160p";if(n>=1440)return "1440p";if(n>=1080)return "1080p";if(n>=720)return "720p";
 if(n>=480)return "480p";if(n>=360)return "360p";if(n>=240)return "240p";if(n>=144)return "144p";return "Auto";
}
function aoCandidate(url,label,quality,subs,id,ep){
 if(!url||!/^https:\/\//i.test(String(url)))return null;
 return {name:label,title:label,url:String(url),quality:quality||"Auto",type:"m3u8",provider:AO_ID,language:"sub",headers:aoHeaders(),subtitles:subs||[],anilistId:String(id),episodeNumber:Number(ep)};
}
function aoSubtitleTracks(videoData){
 var names=videoData&&videoData.metadata&&videoData.metadata.subtitles||{};
 var urls=videoData&&videoData.uri&&videoData.uri.subtitles||{};
 var keys=Object.keys(urls),preferred="en-US";
 keys.sort(function(a,b){return (a===preferred?-1:0)-(b===preferred?-1:0);});
 return keys.map(function(k){var u=urls[k],lang=names[k];if(!u||!lang||!/^https:\/\//i.test(String(u)))return null;return {url:String(u),lang:String(lang)};}).filter(Boolean);
}
async function aoExpandHls(url,label,subs,id,ep){
 var textBody="";
 try{textBody=await(await aoFetch(url,{headers:aoHeaders({"Accept":"*/*"})},9000)).text();}catch(_){}
 if(textBody.indexOf("#EXTM3U")<0){var single=aoCandidate(url,label,"Auto",subs,id,ep);return single?[single]:[];}
 var lines=textBody.split(/\r?\n/),out=[];
 for(var i=0;i<lines.length;i++){
  if(lines[i].indexOf("#EXT-X-STREAM-INF:")!==0)continue;
  var attrs=lines[i],height=(attrs.match(/RESOLUTION=\d+x(\d+)/i)||[])[1],next="";
  for(var j=i+1;j<lines.length;j++){var line=lines[j].trim();if(line&&line.charAt(0)!=="#"){next=line;break;}}
  if(!next)continue;
  var resolved;try{resolved=new URL(next,url).toString();}catch(_){continue;}
  var c=aoCandidate(resolved,label,aoQuality(height),subs,id,ep);if(c)out.push(c);
 }
 if(!out.length){var c0=aoCandidate(url,label,"Auto",subs,id,ep);if(c0)out.push(c0);}
 return out;
}
async function getStreams(anilistId,mediaType,season,episode,extra){
 try{
  var ctx=Object.assign({},aoCtx(),extra||{}),id=String(anilistId||ctx.anilistId||""),ep=Number(episode||ctx.episodeNumber||0);
  if(mediaType!=="anime"||!/^[1-9]\d*$/.test(id)||!Number.isInteger(ep)||ep<1)return[];
  if(ctx.anilistId&&String(ctx.anilistId)!==id)return[];
  if(ctx.episodeNumber&&Number(ctx.episodeNumber)!==ep)return[];
  var contentId=await aoFindContent(ctx),token=await aoToken();
  var authHeaders=aoHeaders({"Authorization":"Bearer "+token});
  var episodes=await aoJson(AO_API+"/content/"+encodeURIComponent(contentId)+"/episodes",{headers:authHeaders},12000);
  if(!episodes||typeof episodes!=="object"||Array.isArray(episodes))return[];
  var episodeKey=Object.keys(episodes).find(function(k){return Number(k)===ep;});
  if(!episodeKey)return[];
  var data=await aoJson(AO_API+"/content/"+encodeURIComponent(contentId)+"/video/"+encodeURIComponent(episodeKey),{headers:authHeaders},12000);
  var stream=data&&data.uri&&data.uri.stream;if(!stream||!/^https:\/\//i.test(String(stream)))return[];
  var subs=aoSubtitleTracks(data),label="AnimeOnsen - Episode "+ep;
  return await aoExpandHls(String(stream),label,subs,id,ep);
 }catch(e){console.log("[AnimeOnsen] "+String(e&&e.message||e));return[];}
}
if(typeof globalThis!=="undefined")globalThis.getStreams=getStreams;
if(typeof module!=="undefined"&&module.exports)module.exports={getStreams:getStreams};
