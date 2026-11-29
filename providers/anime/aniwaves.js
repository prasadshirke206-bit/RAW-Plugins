/*
 * AniWaves — RAW QuickJS port of AniWaves.kt, Dto.kt and VrfCodec.kt.
 *
 * Ports the AniList title -> anime detail ID -> RC4/standard-Base64 VRF
 * episode endpoint -> server endpoint -> embed/source flow, EchoVideo direct
 * files/HLS and shared Dood extraction. BYSE/BYFMS is intentionally omitted:
 * its Kotlin implementation performs device attestation and PoW CAPTCHA
 * verification. The Kotlin PlaylistServer also rewrites HLS bodies/segments;
 * this JS port only emits ordinary upstream HLS URLs that need no body transform.
 */
var AW_ID="aniwaves",AW_BASE="https://aniwaves.ru";
var AW_UA="Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/146.0.0.0 Safari/537.36";
var AW_QUALITY={FHD:"1080p",QHD:"1440p","4K":"2160p",UHD:"2160p",HD:"720p",SD:"480p",LOW:"360p",LOWEST:"240p"};
function awvContext(extra){return Object.assign({},(typeof globalThis!=="undefined"&&globalThis.__CALL_ARGS__)||{},extra||{});}
function awvNorm(v){var s=String(v||"").toLowerCase();if(s.normalize)s=s.normalize("NFKC");return s.replace(/[^a-z0-9]+/g," ").trim();}
function awvTitles(c,m){var t=m&&m.title||{},v=[t.english,t.romaji,t.native,t.userPreferred].concat(m&&m.synonyms||[],c.title||[],c.titles||[],c.aliases||[]),o=[];v.forEach(function(x){if(x&&typeof x==="object")x=x.english||x.romaji||x.native||x.title||"";x=String(x||"").trim();var n=awvNorm(x);if(n&&!o.some(function(y){return awvNorm(y)===n;}))o.push(x);});return o.slice(0,24);}
function awvHeaders(ref){return{"User-Agent":AW_UA,"Accept":"text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8","Referer":ref||AW_BASE+"/"};}
function awvAjaxHeaders(ref){return{"User-Agent":AW_UA,"Accept":"application/json, text/javascript, */*; q=0.01","Referer":ref,"X-Requested-With":"XMLHttpRequest"};}
async function awvFetch(url,init){var r=await fetch(url,init||{});if(!r||!r.ok)throw new Error("AniWaves HTTP "+(r?r.status:"network"));return r;}
async function awvJson(url,init){return await(await awvFetch(url,init)).json();}
async function awvMeta(id,c){var q="query($id:Int){Media(id:$id,type:ANIME){id title{english romaji native userPreferred} synonyms}}",r=await awvJson("https://graphql.anilist.co",{method:"POST",headers:{"Content-Type":"application/json","Accept":"application/json"},body:JSON.stringify({query:q,variables:{id:Number(id)}})}),m=r&&r.data&&r.data.Media;if(!m||String(m.id)!==String(id))throw new Error("AniList ID mismatch");return{id:String(id),titles:awvTitles(c,m)};}
function awvAbs(v,b){try{var u=new URL(String(v||""),b||AW_BASE);return u.protocol==="https:"?u.toString():"";}catch(_){return"";}}
function awvText(v){return String(v||"").replace(/<script\b[\s\S]*?<\/script>/gi," ").replace(/<[^>]+>/g," ").replace(/&amp;/gi,"&").replace(/&quot;/gi,'"').replace(/&#39;|&apos;/gi,"'").replace(/\s+/g," ").trim();}
function awvAttr(tag,key){var m=String(tag||"").match(new RegExp("\\b"+key+"\\s*=\\s*(?:\"([^\"]*)\"|'([^']*)'|([^\\s>]+))","i"));return m?(m[1]||m[2]||m[3]||"").replace(/&amp;/gi,"&"):"";}
function awvRc4(input,key){var data=new TextEncoder().encode(String(input)),k=new TextEncoder().encode(key),s=new Uint8Array(256),out=new Uint8Array(data.length);for(var i=0;i<256;i++)s[i]=i;var j=0;for(var n=0;n<256;n++){j=(j+s[n]+k[n%k.length])&255;var t=s[n];s[n]=s[j];s[j]=t;}var i2=0;j=0;for(var z=0;z<data.length;z++){i2=(i2+1)&255;j=(j+s[i2])&255;var swap=s[i2];s[i2]=s[j];s[j]=swap;out[z]=data[z]^s[(s[i2]+s[j])&255];}var bin="";for(var b=0;b<out.length;b++)bin+=String.fromCharCode(out[b]);return btoa(bin);}
function awvVrf(value){return encodeURIComponent(awvRc4(value,"simple-hash"));}
function awvPagePath(href){try{return new URL(href,AW_BASE).pathname.replace(/\/+$/,"");}catch(_){return"";}}
async function awvFindAnime(meta,c){
 var mapping=c.providerMappings&&c.providerMappings.aniwaves,pref=mapping&&(mapping.url||mapping.animeUrl||mapping.detailUrl),urls=[],seen={};
 if(pref){var p=awvAbs(pref,AW_BASE);if(p&&new URL(p).hostname==="aniwaves.ru"){urls.push(p);seen[p]=1;}}
 for(var i=0;i<meta.titles.length&&i<10;i++){
  var u=AW_BASE+"/filter?keyword="+encodeURIComponent(meta.titles[i])+"&page=1",r=await awvFetch(u,{headers:awvHeaders(AW_BASE+"/")}),html=await r.text();
  var anchors=html.match(/<a\b[^>]*class=["'][^"']*(?:name|d-title)[^"']*["'][^>]*href=["'][^"']+["'][^>]*>[\s\S]*?<\/a>/gi)||[];
  anchors.forEach(function(tagged){
   var tag=(tagged.match(/<a\b[^>]*>/i)||[])[0],href=awvAbs(awvAttr(tag,"href"),AW_BASE),title=awvText(tagged),jp=awvAttr(tag,"data-jp");
   if(!href||new URL(href).hostname!=="aniwaves.ru"||(!awvTitleMatches(title,meta.titles)&&!awvTitleMatches(jp,meta.titles))||seen[href])return;
   seen[href]=1;urls.push(href);
  });
 }
 var valid=[];
 for(var j=0;j<urls.length&&j<8;j++){
  var r2=await awvFetch(urls[j],{headers:awvHeaders(AW_BASE+"/")}),body=await r2.text(),title=(body.match(/<h[12]\b[^>]*class=["'][^"']*\btitle\b[^"']*["'][^>]*>([\s\S]*?)<\/h[12]>/i)||[])[1]||"",id=(body.match(/#watch-main\b[^>]*data-id=["']([^"']+)["']/i)||body.match(/\bdata-id=["']([^"']+)["']/i)||[])[1]||"";
  var titleAliases=[title].concat((body.match(/<[^>]*class=["'][^"']*\bnames\b[^"']*["'][^>]*>([\s\S]*?)<\/[^>]+>/i)||[])[1]||"").join(",");
  if(title&&id&&meta.titles.some(function(x){return awvNorm(titleAliases).split(",").some(function(y){return awvNorm(y.trim())===awvNorm(x);});}))valid.push({url:urls[j],html:body,id:String(id)});
 }
 return valid.length===1?valid[0]:null;
}
function awvTitleMatches(value,titles){var n=awvNorm(value);return !!n&&titles.some(function(x){return awvNorm(x)===n;});}
function awvEpisodes(html,animeUrl){var container=(String(html||"").match(/<div\b[^>]*class=["'][^"']*episodes[^"']*["'][^>]*>[\s\S]*?<\/div>/i)||[])[0]||String(html||""),tags=container.match(/<a\b[^>]*data-num=["'][^"']+["'][^>]*>/gi)||[],out=[],path=awvPagePath(animeUrl);tags.forEach(function(tag){var num=Number(awvAttr(tag,"data-num")),ids=awvAttr(tag,"data-ids");if(!ids||!Number.isFinite(num)||num<=0)return;out.push({number:num,serverIds:ids,url:ids+"&epurl="+path+"/episode/"+encodeURIComponent(String(num))});});return out.reverse();}
function awvHtmlResult(data){return String(data&&data.result||"");}
function awvDivByType(html){
 var src=String(html||""),re=/<div\b[^>]*>/gi,out=[],m;
 while((m=re.exec(src))){
  var tag=m[0],cls=awvAttr(tag,"class").split(/\s+/),type=awvAttr(tag,"data-type");
  if(cls.indexOf("type")<0||!type)continue;
  var depth=1,tokens=/<\/?div\b[^>]*>/gi;tokens.lastIndex=re.lastIndex;var n;
  while((n=tokens.exec(src))){if(/^<\/div/i.test(n[0]))depth--;else depth++;if(depth===0){out.push({type:type,html:src.slice(re.lastIndex,tokens.lastIndex)});break;}}
 }
 return out;
}
function awvServerRows(html,epUrl){
 var groups=awvDivByType(html),out=[];
 groups.forEach(function(group){
  var t=String(group.type).toLowerCase(),label=t==="sub"?"Sub":t==="dub"?"Dub":t==="ssub"?"Soft Sub":t;
  var lis=group.html.match(/<li\b[^>]*data-link-id=["'][^"']+["'][^>]*>[\s\S]*?<\/li>/gi)||[];
  lis.forEach(function(li){
   var tag=(li.match(/<li\b[^>]*>/i)||[])[0],id=awvAttr(tag,"data-link-id"),name=awvText(li);
   if(id&&name)out.push({id:id,name:name,type:label,epUrl:epUrl});
  });
 });
 return out;
}
function awvSourcesParse(s){
 if(typeof s==="string")return{streamUrl:s,qualityFiles:{}};
 if(Array.isArray(s))return awvSourcesParse(s[0]);
 if(s&&typeof s==="object"){
  if(s.streamUrl)return{streamUrl:s.streamUrl,qualityFiles:{}};
  if(s.file)return{streamUrl:s.file,qualityFiles:{}};
  var files={};
  Object.keys(s).forEach(function(k){
   var a=Array.isArray(s[k])?s[k]:[s[k]];
   files[k]=a.map(function(x){return typeof x==="string"?x:x&&(x.file||x.url);}).filter(function(x){return typeof x==="string"&&/^https?:/.test(x);});
  });
  return{streamUrl:"",qualityFiles:files};
 }
 return{streamUrl:"",qualityFiles:{}};
}
function awvCandidate(url,label,q,type,id,ep,headers,subs){if(!/^https:\/\//i.test(String(url||"")))return null;return{name:label,title:label,url:url,quality:q||"Auto",type:type||"m3u8",provider:AW_ID,language:"multi",headers:headers||{},subtitles:subs||[],anilistId:String(id),episodeNumber:Number(ep)};}
function awvQ(value){var s=String(value||"").trim().toUpperCase().replace(/\s+/g,"");if(AW_QUALITY[s])return AW_QUALITY[s];var m=s.match(/^(2160|1440|1080|720|480|360|240|144)P$/);return m?m[1]+"p":"Auto";}
async function awvHls(url,label,id,ep,referer,subs){var headers={"Accept":"*/*","Referer":referer,"User-Agent":AW_UA},r=await awvFetch(url,{headers:headers}),body=await r.text();if(body.indexOf("#EXTM3U")<0)return[];if(/^\s*\d+\s*(?:\r?\n|$)/.test(body)&&!body.includes("#EXTM3U"))return[];var lines=body.split(/\r?\n/),out=[];if(lines.some(function(x){return /^#EXT-X-MEDIA:/i.test(x)&&/\bTYPE=AUDIO\b/i.test(x);})){var master=awvCandidate(url,label+" - Auto","Auto","m3u8",id,ep,headers,subs);return master?[master]:[];}for(var i=0;i<lines.length;i++){var line=lines[i].trim();if(line.indexOf("#EXT-X-STREAM-INF:")!==0)continue;var h=(line.match(/RESOLUTION=\d+x(\d+)/i)||[])[1],next="";for(var j=i+1;j<lines.length;j++){var x=lines[j].trim();if(x&&x.charAt(0)!=="#"){next=x;break;}}var abs=next?awvAbs(next,url):"",q=awvQ(h?String(h)+"p":"");var item=abs&&awvCandidate(abs,label+" - "+q,q,"m3u8",id,ep,headers,subs);if(item)out.push(item);}if(!out.length){var direct=awvCandidate(url,label+" - Auto","Auto","m3u8",id,ep,headers,subs);if(direct)out.push(direct);}return out;}
async function awvDood(embed,label,id,ep,episodeUrl){var shared=typeof globalThis!=="undefined"&&globalThis.RAWAnimeExtractors;if(!shared||!shared.dood)return[];var videos=await shared.dood(embed,{provider:AW_ID,anilistId:id,episodeNumber:ep,labelPrefix:label,pageHeaders:{"Referer":episodeUrl}});return videos.map(function(v){v.name=label+" - Doodstream 1080p";v.title=v.name;v.quality="1080p";v.type="mp4";return v;});}
async function awvEcho(embed,label,id,ep){var u=new URL(embed),videoId=u.pathname.split("/").filter(Boolean).pop();if(!videoId)return[];var getSources=embed.substring(0,embed.lastIndexOf("/"))+"/getSources?id="+encodeURIComponent(videoId),payload=await awvJson(getSources,{headers:{"Accept":"*/*","Referer":embed,"User-Agent":AW_UA}}),sources=awvSourcesParse(payload&&payload.sources),subs=(payload&&payload.tracks||[]).filter(function(t){return t&&t.file&&(!t.kind||String(t.kind).toLowerCase()==="captions");}).map(function(t){var url=awvAbs(t.file,embed);return url?{url:url,lang:t.label||"Subtitle"}:null;}).filter(Boolean),labelPrefix=label,videoReferer="https://"+u.host+"/",out=[];Object.keys(sources.qualityFiles||{}).forEach(function(k){(sources.qualityFiles[k]||[]).forEach(function(file){var url=awvAbs(file,embed),q=awvQ(k),type=/\.mkv(?:$|[?#])/i.test(url)?"mkv":/\.mp4(?:$|[?#])/i.test(url)?"mp4":"";if(type){var c=awvCandidate(url,labelPrefix+" - "+q,q,type,id,ep,{"Referer":videoReferer,"User-Agent":AW_UA},subs);if(c)out.push(c);}});});if(out.length)return out;if(sources.streamUrl&&/^https:\/\//i.test(sources.streamUrl))return await awvHls(sources.streamUrl,labelPrefix,id,ep,videoReferer,subs);return[];}
async function awvResolveHoster(hoster,id,ep){var srcUrl=AW_BASE+"/ajax/sources?id="+hoster.id+"&asi=0&autoPlay=0",data=await awvJson(srcUrl,{headers:awvAjaxHeaders(AW_BASE+hoster.epUrl)}),embed=data&&data.result&&data.result.url;if(!embed||!/^https:\/\//i.test(embed))return[];var low=embed.toLowerCase(),server=hoster.name.toLowerCase(),label=hoster.name+" - "+hoster.type;if(low.includes("mfw09")||low.includes("gn1r5n")||low.includes("byfms")||low.includes("filemoon")||server==="byfms")return[];if(low.includes("dood")||low.includes("myvidplay")||low.includes("playmogo")||server==="dghg")return await awvDood(embed,label,id,ep,AW_BASE+hoster.epUrl);return await awvEcho(embed,label,id,ep);}
async function getStreams(anilistId,mediaType,season,episode,extra){try{var c=awvContext(extra),id=String(anilistId||c.anilistId||""),ep=Number(episode||c.episodeNumber||0);if(mediaType!=="anime"||!/^[1-9]\d*$/.test(id)||!Number.isFinite(ep)||ep<=0)return[];var meta=await awvMeta(id,c),selected=await awvFindAnime(meta,c);if(!selected)return[];var detail=await awvFetch(selected.url,{headers:awvHeaders(AW_BASE+"/")}),detailHtml=await detail.text(),animePath=awvPagePath(selected.url),animeId=selected.id;if(!animeId)return[];var listUrl=AW_BASE+"/ajax/episode/list/"+encodeURIComponent(animeId)+"?vrf="+awvVrf(animeId),listData=await awvJson(listUrl,{headers:awvAjaxHeaders(selected.url)}),episodes=awvEpisodes(awvHtmlResult(listData),selected.url),chosen=episodes.filter(function(x){return Math.abs(x.number-ep)<0.0001;});if(chosen.length!==1)return[];var episode=chosen[0],episodePath=episode.url.slice(episode.url.indexOf("&epurl=")+7).split("&mal=")[0],serverUrl=AW_BASE+"/ajax/server/list?servers="+episode.serverIds,serverData=await awvJson(serverUrl,{headers:awvAjaxHeaders(AW_BASE+episodePath)}),hosters=awvServerRows(awvHtmlResult(serverData),episodePath),out=[];for(var i=0;i<hosters.length;i++){try{var found=await awvResolveHoster(hosters[i],id,ep);found.forEach(function(x){if(!out.some(function(y){return y.url===x.url;}))out.push(x);});}catch(e){console.log("[AniWaves] "+hosters[i].name+": "+String(e&&e.message||e));}}var pref=String(c.preferredQuality||c.qualityPreference||"1080p");out.sort(function(a,b){return Number(b.quality===pref)-Number(a.quality===pref);});return out;}catch(e){console.log("[AniWaves] "+String(e&&e.message||e));return[];}}
if(typeof globalThis!=="undefined")globalThis.getStreams=getStreams;
if(typeof module!=="undefined"&&module.exports)module.exports={getStreams:getStreams,__test:{normalize:awvNorm,vrf:awvVrf,episodes:awvEpisodes,servers:awvServerRows,sources:awvSourcesParse,quality:awvQ}};
