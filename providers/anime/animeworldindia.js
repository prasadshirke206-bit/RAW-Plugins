/*
 * AnimeWorld India — RAW QuickJS anime provider port.
 * Source references: AnimeWorldIndia.kt, AnimeWorldIndiaFilters.kt,
 * and MyStreamExtractor.kt. The runtime contract is stream-only.
 *
 * Resolution mirrors Kotlin:
 * AniList title -> /advanced-search -> detail page season_list ->
 * /wp-json/kiranime/v1/episode -> Mystream watch -> session-cookie HLS.
 */
var AWI_ID = "animeworldindia";
var AWI_BASE = "https://anime-world.co";
var AWI_UA = "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";
var AWI_LANG = { bn:"bengali", en:"english", hi:"hindi", ja:"japanese", ml:"malayalam", mr:"marathi", ta:"tamil", te:"telugu" };
var AWI_QUALITY = [2160,1440,1080,720,480,360,240,144];

function awContext(extra) {
  return Object.assign({}, (typeof globalThis !== "undefined" && globalThis.__CALL_ARGS__) || {}, extra || {});
}
function awNorm(value) {
  var s = String(value || "").toLowerCase();
  if (s.normalize) s = s.normalize("NFKC");
  return s.replace(/[^a-z0-9]+/g, " ").trim();
}
function awAliases(context, media) {
  var title = media && media.title || {};
  var values = [title.english,title.romaji,title.native,title.userPreferred]
    .concat(media && media.synonyms || [], context.title || [], context.titles || [], context.aliases || [], context.synonyms || []);
  var out = [];
  values.forEach(function (value) {
    if (value && typeof value === "object") value = value.english || value.romaji || value.native || value.title || "";
    value = String(value || "").trim();
    var key = awNorm(value);
    if (key && !out.some(function (other) { return awNorm(other) === key; })) out.push(value);
  });
  return out.slice(0, 24);
}
function awHeaders(referer) {
  return {
    "User-Agent": AWI_UA,
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "en-US,en;q=0.9",
    "Referer": referer || AWI_BASE + "/"
  };
}
async function awFetch(url, options) {
  var r = await fetch(url, options || {});
  if (!r || !r.ok) throw new Error("AnimeWorldIndia HTTP " + (r ? r.status : "network"));
  return r;
}
async function awMeta(id, context) {
  var query = "query ($id: Int) { Media(id: $id, type: ANIME) { id title { english romaji native userPreferred } synonyms } }";
  var r = await awFetch("https://graphql.anilist.co", {
    method:"POST",
    headers:{"Content-Type":"application/json","Accept":"application/json"},
    body:JSON.stringify({query:query,variables:{id:Number(id)}})
  });
  var data = await r.json();
  var media = data && data.data && data.data.Media;
  if (!media || String(media.id) !== String(id)) throw new Error("AniList identity mismatch");
  var titles = awAliases(context, media);
  if (!titles.length) throw new Error("AniList title aliases unavailable");
  return {id:String(media.id),titles:titles};
}
function awBase(context) {
  var mapping = context.providerMappings && context.providerMappings.animeworldindia;
  var candidate = String(mapping && mapping.baseUrl || context.animeWorldIndiaBaseUrl || AWI_BASE).replace(/\/+$/,"");
  try {
    var u = new URL(candidate);
    return u.protocol === "https:" && u.hostname.toLowerCase() === "anime-world.co" ? u.origin : AWI_BASE;
  } catch (_) { return AWI_BASE; }
}
function awLanguage(context) {
  var mapping = context.providerMappings && context.providerMappings.animeworldindia;
  var settings = context.providerSettings && context.providerSettings.animeworldindia;
  var raw = String(settings && (settings.language || settings.lang) ||
    mapping && (mapping.language || mapping.lang) ||
    context.providerLanguage || context.sourceLanguage || context.languageCode || context.lang || "").trim().toLowerCase();
  if (AWI_LANG[raw]) return AWI_LANG[raw];
  return Object.keys(AWI_LANG).some(function (key) { return AWI_LANG[key] === raw; }) ? raw : "";
}
function awDecode(value) {
  return String(value || "").replace(/&nbsp;/gi," ").replace(/&amp;/gi,"&").replace(/&quot;/gi,'"')
    .replace(/&#39;|&apos;/gi,"'").replace(/&lt;/gi,"<").replace(/&gt;/gi,">")
    .replace(/&#(x[0-9a-f]+|\d+);/gi,function (_,code) {
      var n = code.charAt(0).toLowerCase() === "x" ? parseInt(code.slice(1),16) : parseInt(code,10);
      return Number.isFinite(n) && n >= 0 && n <= 0x10ffff ? String.fromCodePoint(n) : _;
    });
}
function awText(html) {
  return awDecode(String(html || "").replace(/<script\b[\s\S]*?<\/script>/gi," ")
    .replace(/<style\b[\s\S]*?<\/style>/gi," ").replace(/<[^>]+>/g," ")).replace(/\s+/g," ").trim();
}
function awAttr(tag, name) {
  var re = new RegExp("\\b" + name + "\\s*=\\s*(?:\"([^\"]*)\"|'([^']*)'|([^\\s>]+))","i");
  var m = String(tag || "").match(re);
  return m ? awDecode(m[1] || m[2] || m[3] || "") : "";
}
function awDivs(html, className) {
  var source = String(html || ""), tokens = /<\/?div\b[^>]*>/gi, stack = [], found = [], m;
  while ((m = tokens.exec(source))) {
    if (/^<\/div/i.test(m[0])) {
      var node = stack.pop();
      if (node && node.target) found.push(source.slice(node.start,tokens.lastIndex));
    } else {
      stack.push({start:m.index,target:awAttr(m[0],"class").split(/\s+/).indexOf(className) >= 0});
    }
  }
  return found;
}
function awCards(html) {
  return awDivs(html,"col-span-1").map(function (card) {
    var a = card.match(/<a\b[^>]*>/i);
    var t = card.match(/<div\b[^>]*class=["'][^"']*font-medium[^"']*line-clamp-2[^"']*mb-3[^"']*["'][^>]*>([\s\S]*?)<\/div>/i);
    return {href:a ? awAttr(a[0],"href") : "",title:t ? awText(t[1]) : ""};
  }).filter(function (row) { return row.href && row.title; });
}
function awTitleMatch(value, aliases) {
  var key = awNorm(value);
  return !!key && aliases.some(function (alias) { return awNorm(alias) === key; });
}
function awSiteUrl(value, base) {
  try {
    var u = new URL(String(value || ""),base);
    return u.protocol === "https:" && u.hostname.toLowerCase() === "anime-world.co" ? u.toString() : "";
  } catch (_) { return ""; }
}
function awSeasonList(html) {
  var source = String(html || ""), marker = source.indexOf("var season_list =");
  if (marker < 0) throw new Error("season_list missing");
  var start = source.indexOf("[",marker);
  if (start < 0) throw new Error("season_list invalid");
  var depth=0, quoted=false, escaped=false;
  for (var i=start;i<source.length;i++) {
    var ch=source.charAt(i);
    if (quoted) {
      if (escaped) escaped=false;
      else if (ch === "\\") escaped=true;
      else if (ch === '"') quoted=false;
      continue;
    }
    if (ch === '"') quoted=true;
    else if (ch === "[") depth++;
    else if (ch === "]" && --depth === 0) {
      var rows=JSON.parse(source.slice(start,i+1));
      if (!Array.isArray(rows) || !rows.length) throw new Error("season_list empty");
      return rows;
    }
  }
  throw new Error("season_list JSON incomplete");
}
function awExactEpisode(seasons, requested) {
  var fallback=1, single=seasons.length===1, matches=[];
  seasons.forEach(function (season) {
    var all=season && season.episodes && season.episodes.all;
    if (!Array.isArray(all)) throw new Error("episode list invalid");
    all.slice().reverse().forEach(function (row) {
      var rawNumber=String(row && row.metadata && row.metadata.number || "");
      var parsed=/^[+-]?\\d+$/.test(rawNumber) ? Number(rawNumber) : NaN;
      var parsed=Number.isFinite(parsed) ? parsed : fallback;
      var assigned=single ? parsed : fallback;
      if (Math.abs(assigned-requested)<0.0001) matches.push(row);
      fallback++;
    });
  });
  return matches.length===1 ? matches[0] : null;
}
function awPlayers(body) {
  var source=String(body || ""), re=/"players"\s*:/g, m,last=null;
  while ((m=re.exec(source))) last=m;
  if (!last) throw new Error("players list missing");
  var start=source.indexOf("[",last.index+last[0].length);
  if (start<0) throw new Error("players list invalid");
  var depth=0, quoted=false, escaped=false;
  for (var i=start;i<source.length;i++) {
    var ch=source.charAt(i);
    if (quoted) {
      if (escaped) escaped=false;
      else if (ch==="\\") escaped=true;
      else if (ch==='"') quoted=false;
      continue;
    }
    if (ch==='"') quoted=true;
    else if (ch==="[") depth++;
    else if (ch==="]" && --depth===0) {
      var rows=JSON.parse(source.slice(start,i+1));
      if (!Array.isArray(rows)) throw new Error("players is not an array");
      return rows;
    }
  }
  throw new Error("players JSON incomplete");
}
function awHeader(response,name) {
  try { return response && response.headers && response.headers.get ? response.headers.get(name) || "" : ""; }
  catch (_) { return ""; }
}
function awCookie(response) {
  var value=awHeader(response,"set-cookie"), m=String(value).match(/(?:^|[,;]\s*)PHPSESSID=([^;,\s]+)/i);
  return m ? "PHPSESSID=" + m[1] : "";
}
function awHttps(value,base) {
  try { var u=new URL(String(value || ""),base); return u.protocol==="https:" ? u.toString() : ""; }
  catch (_) { return ""; }
}
function awQuality(height) {
  var n=Number(height || 0);
  return AWI_QUALITY.indexOf(n)>=0 ? n+"p" : "Auto";
}
function awVariants(body,manifestUrl) {
  var lines=String(body || "").split(/\r?\n/), out=[];
  for (var i=0;i<lines.length;i++) {
    var line=lines[i].trim();
    if (line.indexOf("#EXT-X-STREAM-INF:")!==0) continue;
    var res=(line.match(/(?:^|,)RESOLUTION=\d+x(\d+)/i)||[])[1];
    var name=(line.match(/(?:^|,)NAME="([^"]+)"/i)||[])[1] || "";
    var next="";
    for (var j=i+1;j<lines.length;j++) {
      var x=lines[j].trim();
      if (x && x.charAt(0)!=="#") { next=x; break; }
    }
    var url=next ? awHttps(next,manifestUrl) : "";
    if (!url) continue;
    var quality=res ? awQuality(res) : (/^(2160|1440|1080|720|480|360|240|144)p$/i.test(name) ? name.toLowerCase() : "Auto");
    if (!out.some(function (item) { return item.url===url; })) out.push({url:url,quality:quality});
  }
  return out;
}
function awCandidate(variant,player,identity,headers) {
  var language=String(player.language || "");
  var label="["+(language || "Unknown")+"] MyStream: "+variant.quality;
  return {name:label,title:label,url:variant.url,quality:variant.quality,type:"m3u8",
    provider:AWI_ID,language:language,headers:headers,subtitles:[],
    anilistId:String(identity.anilistId),episodeNumber:Number(identity.episodeNumber)};
}
async function awMyStream(player,identity,detailUrl) {
  var watchUrl=awHttps(player.url,detailUrl);
  if (!watchUrl) return [];
  var response=await awFetch(watchUrl,{headers:awHeaders(AWI_BASE+"/")});
  var html=await response.text();
  var host=watchUrl.split("/watch")[0];
  if (!host || host===watchUrl || host.indexOf("https://")!==0) return [];
  // Exact Kotlin MyStreamExtractor substring chain around sniff(..., "streamCode").
  var at=html.indexOf("sniff(");
  if (at<0) return [];
  var call=html.slice(at+6), marker=call.indexOf(', "');
  if (marker<0) return [];
  var start=marker+3, end=call.indexOf('"',start), code=call.slice(start,end);
  if (end<=start || code.length>512 || /[\\r\\n]/.test(code)) return [];
  var master=host+"/m3u8/"+encodeURIComponent(code)+"/master.txt?s=1&cache=1";
  var headers=awHeaders(AWI_BASE+"/");
  headers.Cookie=awCookie(response);
  headers.Accept="*/*";
  var playlistResponse=await awFetch(master,{headers:headers});
  var body=await playlistResponse.text();
  if (body.indexOf("#EXTM3U")<0) return [];
  var variants=awVariants(body,master);
  if (!variants.length) {
    if (/#EXTINF:|#EXT-X-TARGETDURATION:|#EXT-X-MEDIA-SEQUENCE:/i.test(body)) variants.push({url:master,quality:"Auto"});
    else return [];
  }
  return variants.map(function (variant) { return awCandidate(variant,player,identity,headers); });
}
async function awSelectSite(base,meta,requested,context) {
  var mapping=context.providerMappings && context.providerMappings.animeworldindia;
  var preferred=mapping && (mapping.url || mapping.siteUrl || mapping.detailUrl);
  var candidates=[],seen={};
  if (preferred) {
    var mapped=awSiteUrl(preferred,base);
    if (mapped) { candidates.push(mapped); seen[mapped]=true; }
  }
  var language=awLanguage(context);
  for (var i=0;i<meta.titles.length && i<10;i++) {
    var url=base+"/advanced-search/page/1/?s_keyword="+encodeURIComponent(meta.titles[i])+"&s_lang="+encodeURIComponent(language);
    var page=await awFetch(url,{headers:awHeaders(base+"/")});
    awCards(await page.text()).forEach(function (row) {
      if (!awTitleMatch(row.title,meta.titles)) return;
      var detail=awSiteUrl(row.href,base);
      if (detail && !seen[detail]) { seen[detail]=true; candidates.push(detail); }
    });
  }
  var matches=[];
  for (var c=0;c<candidates.length && c<12;c++) {
    try {
      var r=await awFetch(candidates[c],{headers:awHeaders(base+"/")});
      var html=await r.text();
      var title=(html.match(/<h2\b[^>]*class=["'][^"']*text-4xl[^"']*["'][^>]*>([\s\S]*?)<\/h2>/i)||[])[1];
      if (!title || !awTitleMatch(awText(title),meta.titles)) continue;
      var episode=awExactEpisode(awSeasonList(html),requested);
      if (!episode || !Number.isInteger(Number(episode.id)) || Number(episode.id)<=0) continue;
      matches.push({url:candidates[c],episodeId:String(episode.id)});
    } catch (error) {
      console.log("[AnimeWorldIndia] site candidate failed: "+String(error && error.message || error));
    }
  }
  return matches.length===1 ? matches[0] : null;
}
function awSort(candidates,context) {
  var preferred=String(context.preferredQuality || context.preferred_quality || context.qualityPreference || "1080").toLowerCase().replace(/p$/,"");
  return candidates.slice().sort(function (a,b) {
    function rank(x) {
      var q=String(x.quality || "Auto").toLowerCase().replace(/p$/,"");
      return q===preferred ? 0 : 1;
    }
    return rank(a)-rank(b);
  });
}
async function getStreams(anilistId,mediaType,season,episode,extraArgs) {
  try {
    var context=awContext(extraArgs), id=String(anilistId || context.anilistId || "");
    var requested=Number(episode || context.episodeNumber || 0);
    if (mediaType!=="anime" || !/^[1-9]\d*$/.test(id) || !Number.isInteger(requested) || requested<=0) return [];
    var base=awBase(context), meta=await awMeta(id,context);
    var selected=await awSelectSite(base,meta,requested,context);
    if (!selected) return [];
    var episodeUrl=base+"/wp-json/kiranime/v1/episode?id="+encodeURIComponent(selected.episodeId);
    var episodeResponse=await awFetch(episodeUrl,{headers:awHeaders(selected.url)});
    var players=awPlayers(await episodeResponse.text()).filter(function (p) {
      return p && p.type==="stream" && String(p.url || "").trim() && p.server==="Mystream";
    });
    var language=awLanguage(context);
    if (language) players=players.filter(function (p) { return String(p.language || "").toLowerCase()===language; });
    if (!players.length) return [];
    var identity={anilistId:id,episodeNumber:requested}, output=[],seen={};
    for (var p=0;p<players.length;p++) {
      try {
        var videos=await awMyStream(players[p],identity,selected.url);
        videos.forEach(function (candidate) {
          if (!seen[candidate.url]) { seen[candidate.url]=true; output.push(candidate); }
        });
      } catch (error) {
        console.log("[AnimeWorldIndia] Mystream failed: "+String(error && error.message || error));
      }
    }
    return awSort(output,context);
  } catch (error) {
    console.log("[AnimeWorldIndia] resolve failed: "+String(error && error.message || error));
    return [];
  }
}
if (typeof globalThis!=="undefined") globalThis.getStreams=getStreams;
if (typeof module!=="undefined" && module.exports) module.exports={
  getStreams:getStreams,
  __test:{normalizeTitle:awNorm,language:awLanguage,searchCards:awCards,exactEpisode:awExactEpisode,
    parsePlayers:awPlayers,cookie:awCookie,variants:awVariants,seasonList:awSeasonList}
};
