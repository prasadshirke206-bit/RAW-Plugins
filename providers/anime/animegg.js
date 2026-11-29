/* AnimeGG — Kotlin selectors, episode IDs and iframe videoSources parser. */
var AG_ID="animegg",AG_BASE="https://www.animegg.org",AG_UA="Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
function agNorm(s){return String(s||"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim();}
async function agFetch(url,referer){var r=await fetch(url,{headers:{"User-Agent":AG_UA,"Accept":"text/html,application/json,*/*","Referer":referer||AG_BASE+"/"}});if(!r||!r.ok)throw new Error("AnimeGG HTTP "+(r?r.status:"network"));return r;}
async function agMeta(id,c){var titles=[].concat(c.title||[],c.titles||[],c.aliases||[]).map(function(x){return typeof x==="string"?x:(x&&(x.english||x.romaji||x.native))||"";}).filter(Boolean);if(titles.length)return{titles:titles};var j=await(await fetch("https://graphql.anilist.co",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({query:"query($id:Int){Media(id:$id,type:ANIME){id title{english romaji native userPreferred} synonyms}}",variables:{id:Number(id)}})})).json(),m=j&&j.data&&j.data.Media;if(!m||String(m.id)!==String(id))throw new Error("AniList mismatch");return{titles:[m.title.english,m.title.romaji,m.title.native,m.title.userPreferred].concat(m.synonyms||[]).filter(Boolean)};}
async function agFind(meta,c){var m=c.providerMappings&&c.providerMappings.animegg,v=typeof m==="object"?(m.url||m.slug):m;if(v)return new URL(String(v),AG_BASE).toString();var html=await(await agFetch(AG_BASE+"/search/?q="+encodeURIComponent(meta.titles[0]||""))).text(),rows=html.match(/<div\b[^>]*class=["'][^"']*mse[^"']*["'][^>]*>[\s\S]*?<\/div>/gi)||[],hits=[];for(var i=0;i<rows.length;i++){var href=(rows[i].match(/href=["']([^"']+)["']/i)||[])[1]||"",title=(rows[i].match(/<h2[^>]*>([\s\S]*?)<\/h2>/i)||[])[1]||"";if(href&&meta.titles.some(function(t){return agNorm(t)===agNorm(title.replace(/<[^>]+>/g," "));}))hits.push(new URL(href,AG_BASE).toString());}hits=Array.from(new Set(hits));return hits.length===1?hits[0]:"";}
function agEpisodes(html){
 var anchors=String(html||"").match(/<a\b[^>]*class=["'][^"']*anm_det_pop[^"']*["'][^>]*>[\s\S]*?<\/a>/gi)||[],out=[];
 for(var i=0;i<anchors.length;i++){
  var href=(anchors[i].match(/href=["']([^"']+)["']/i)||[])[1]||"",text=anchors[i].replace(/<[^>]+>/g," ").replace(/\s+/g," ").trim();
  var num=(text.match(/(\d+(?:\.\d+)?)(?:-\d+(?:\.\d+)?)?$/)||text.match(/(?:episode|ep)\s*(\d+(?:\.\d+)?)/i)||[])[1],episodeNumber=num?Number(num):i+1;
  if(href&&episodeNumber>0)out.push({url:new URL(href,AG_BASE).toString(),number:episodeNumber});
 }
 return out;
}
function agJsonValue(script){
 var raw=(String(script||"").match(/var\s+videoSources\s*=\s*([\s\S]*?);/i)||[])[1];if(!raw)return[];
 var fixed=raw.replace(/(^|[{,]\s*)([A-Za-z_$][\w$]*)\s*:/g,'$1"$2":').replace(/,\s*([}\]])/g,"$1");
 try{var parsed=JSON.parse(fixed);return Array.isArray(parsed)?parsed:[];}
 catch(e){console.log("[AnimeGG] videoSources parse: "+String(e));return[];}
}
async function agCandidate(url,label,id,ep,lang,headers){if(/\.m3u8(?:$|[?#])/i.test(url)){var h=globalThis.RAW_HOST;if(!h||typeof h.createAnimeMediaProxy!=="function")return[];try{var res=await agFetch(url,headers.Referer),body=await res.text();if(body.indexOf("#EXTM3U")<0)return[];var local=String(h.createAnimeMediaProxy({url:url,headers:headers,options:{rewriteManifests:true}})||"");if(!/^http:\/\/127\.0\.0\.1:\d+\/raw-anime\//i.test(local))return[];return[{name:label,title:label,url:local,quality:"Auto",type:"m3u8",provider:AG_ID,language:lang,headers:{},subtitles:[],anilistId:String(id),episodeNumber:Number(ep)}];}catch(e){console.log("[AnimeGG] native HLS "+String(e));return[];}}return[{name:label,title:label,url:url,quality:(label.match(/\d{3,4}p/i)||[])[0]||"Auto",type:"mp4",provider:AG_ID,language:lang,headers:headers,subtitles:[],anilistId:String(id),episodeNumber:Number(ep)}];}
function agIframeMode(html,index,fallback){
 var before=String(html||"").slice(0,index),tags=before.match(/<div\b[^>]*>/gi)||[];
 for(var i=tags.length-1;i>=0;i--){
  var tag=tags[i];if(!/class=["'][^"']*tab-pane[^"']*["']/i.test(tag))continue;
  var id=(tag.match(/\bid=["']([^"']+)["']/i)||[])[1]||"";
  if(/dubbed/i.test(id))return"dub";if(/raw/i.test(id))return"raw";if(/subbed/i.test(id))return"sub";
 }
 return String(fallback||"sub").toLowerCase();
}
async function getStreams(anilistId,mediaType,season,episode,extra){
 try{
  var c=Object.assign({},globalThis.__CALL_ARGS__||{},extra||{}),id=String(anilistId||c.anilistId||""),ep=Number(episode||c.episodeNumber||0);
  if(mediaType!=="anime"||!/^[1-9]\d*$/.test(id)||!Number.isFinite(ep)||ep<=0)return[];
  var meta=await agMeta(id,c),animeUrl=await agFind(meta,c);if(!animeUrl)return[];
  var detail=await(await agFetch(animeUrl)).text(),episodes=agEpisodes(detail),matches=episodes.filter(function(x){return Math.abs(x.number-ep)<0.0001;});
  if(matches.length!==1)return[];
  var episodeUrl=matches[0].url,html=await(await agFetch(episodeUrl,animeUrl)).text(),iframes=Array.from(html.matchAll(/<iframe\b[^>]*src=["']([^"']+)["'][^>]*>/gi)),fallback=String(c.preferredAudio||"sub").toLowerCase(),out=[];
  for(var i=0;i<iframes.length;i++){
   var src=iframes[i][1];if(!src)continue;
   var mode=agIframeMode(html,iframes[i].index,fallback),embed=new URL(src,episodeUrl).toString(),host=(new URL(embed)).host;
   var player=await(await agFetch(embed,episodeUrl)).text(),scripts=player.match(/<script\b[^>]*>[\s\S]*?<\/script>/gi)||[];
   var script=scripts.map(function(x){return x.replace(/^<script[^>]*>|<\/script>$/gi,"");}).find(function(x){return /var\s+videoSources\s*=/.test(x);})||"";
   var streams=agJsonValue(script);
   for(var j=0;j<streams.length;j++){
    var stream=streams[j],file=String(stream.file||"");if(!file)continue;
    var url=new URL(file,embed).toString(),quality=String(stream.label||"Auto"),lang=mode==="dub"?"[DUBBED]":mode==="raw"?"[RAW]":"[SUBBED]",label=lang+" AnimeGG: "+quality;
    out=out.concat(await agCandidate(url,label,id,ep,mode,{"User-Agent":AG_UA,"Referer":"https://"+host+"/"}));
   }
  }
  return out;
 }catch(e){console.log("[AnimeGG] "+String(e&&e.message||e));return[];}
}
if(typeof globalThis!=="undefined")globalThis.getStreams=getStreams;
if(typeof module!=="undefined"&&module.exports)module.exports={getStreams:getStreams,parseSources:agJsonValue,episodeLinks:agEpisodes,iframeMode:agIframeMode};
