/*
 * AnimeOnsen — RAW QuickJS anime provider ported from AnimeOnsen.kt,
 * AOAPIInterceptor.kt and SearchInterceptor.kt.
 *
 * Keeps AniList identity at the RAW boundary, verifies AnimeOnsen's MAL mapping,
 * selects one exact episode, and emits only observed HTTPS media/subtitle URLs.
 */
var AO_ID = "animeonsen";
var AO_BASE = "https://www.animeonsen.xyz";
var AO_API = "https://api.animeonsen.xyz/v4";
var AO_SEARCH = "https://search.animeonsen.xyz";
var AO_AUTH = "https://auth.animeonsen.xyz/oauth/token";
var AO_UA = "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Mobile Safari/537.3";
// These public AnimeOnsen extension client credentials are present in the
// original open-source Kotlin AOAPIInterceptor, not RAW application secrets.
var AO_CLIENT_ID = "f296be26-28b5-4358-b5a1-6259575e23b7";
var AO_CLIENT_SECRET = "349038c4157d0480784753841217270c3c5b35f4281eaee029de21cb04084235";
var aoApiToken = "";
var aoApiTokenExpiresAt = 0;

function aoContext(extra) {
  return Object.assign({}, (typeof globalThis !== "undefined" && globalThis.__CALL_ARGS__) || {}, extra || {});
}
function aoNorm(value) {
  var text = String(value || "").toLowerCase();
  if (text.normalize) text = text.normalize("NFKC");
  return text.replace(/[^a-z0-9]+/g, " ").trim();
}
function aoHeaders(referer) {
  return {
    "User-Agent": AO_UA,
    "Accept": "application/json, text/plain, */*",
    "Accept-Language": "en-US,en;q=0.9",
    "Referer": referer || AO_BASE + "/",
    "Origin": AO_BASE,
    "Sec-Fetch-Dest": "empty",
    "Sec-Fetch-Mode": "cors",
    "Sec-Fetch-Site": "same-site"
  };
}
function aoTimeout(promise, milliseconds, label) {
  var timer;
  return Promise.race([
    promise,
    new Promise(function (_, reject) {
      timer = setTimeout(function () { reject(new Error((label || "AnimeOnsen") + " timeout")); }, milliseconds || 12000);
    })
  ]).then(function (value) {
    clearTimeout(timer);
    return value;
  }, function (error) {
    clearTimeout(timer);
    throw error;
  });
}
async function aoRawFetch(url, options, timeoutMs) {
  return await aoTimeout(fetch(url, options || {}), timeoutMs || 12000, "AnimeOnsen request");
}
async function aoFetch(url, options, timeoutMs) {
  var response = await aoRawFetch(url, options, timeoutMs);
  if (!response || !response.ok) throw new Error("AnimeOnsen HTTP " + (response ? response.status : "network"));
  return response;
}
async function aoJson(response, label) {
  try { return await response.json(); }
  catch (_) { throw new Error("AnimeOnsen invalid " + (label || "JSON") + " response"); }
}
function aoFormEncode(value) { return encodeURIComponent(String(value)).replace(/%20/g, "+"); }
async function aoRefreshApiToken(force) {
  if (!force && aoApiToken && Date.now() + 10000 < aoApiTokenExpiresAt) return aoApiToken;
  var body = "client_id=" + aoFormEncode(AO_CLIENT_ID) +
    "&client_secret=" + aoFormEncode(AO_CLIENT_SECRET) +
    "&grant_type=client_credentials";
  var response = await aoFetch(AO_AUTH, {
    method: "POST",
    headers: {
      "User-Agent": AO_UA,
      "Accept": "application/json",
      "Origin": AO_BASE,
      "Referer": AO_BASE + "/",
      "Content-Type": "application/x-www-form-urlencoded"
    },
    body: body
  }, 12000);
  var data = await aoJson(response, "OAuth");
  var token = String(data && data.access_token || "");
  if (!token) throw new Error("AnimeOnsen API access token missing");
  var ttl = Number(data.expires_in || 300);
  aoApiToken = token;
  aoApiTokenExpiresAt = Date.now() + Math.max(30, Math.min(ttl, 3600)) * 1000;
  return token;
}
async function aoApiRequest(path, timeoutMs) {
  var token = await aoRefreshApiToken(false);
  var headers = aoHeaders(AO_BASE + "/");
  headers.Authorization = "Bearer " + token;
  var response = await aoRawFetch(AO_API + path, { headers: headers }, timeoutMs || 12000);
  if (response && response.status === 401) {
    aoApiToken = "";
    aoApiTokenExpiresAt = 0;
    token = await aoRefreshApiToken(true);
    headers.Authorization = "Bearer " + token;
    response = await aoRawFetch(AO_API + path, { headers: headers }, timeoutMs || 12000);
  }
  if (!response || !response.ok) throw new Error("AnimeOnsen API HTTP " + (response ? response.status : "network"));
  return response;
}
async function aoAniListMeta(id, context) {
  var query = "query ($id: Int) { Media(id: $id, type: ANIME) { id idMal title { english romaji native userPreferred } synonyms } }";
  var response = await aoFetch("https://graphql.anilist.co", {
    method: "POST",
    headers: { "Content-Type": "application/json", "Accept": "application/json" },
    body: JSON.stringify({ query: query, variables: { id: Number(id) } })
  }, 12000);
  var data = await aoJson(response, "AniList");
  var media = data && data.data && data.data.Media;
  if (!media || String(media.id) !== String(id)) throw new Error("AniList identity mismatch");
  var titles = [
    media.title && media.title.english,
    media.title && media.title.romaji,
    media.title && media.title.native,
    media.title && media.title.userPreferred
  ].concat(media.synonyms || []);
  titles = titles.filter(Boolean).map(String).filter(function (value, index, all) {
    var normalized = aoNorm(value);
    return normalized && all.findIndex(function (other) { return aoNorm(other) === normalized; }) === index;
  });
  var suppliedTitles = [].concat(context.title || [], context.titles || [], context.aliases || []).filter(Boolean).map(function (value) {
    if (typeof value === "string") return value;
    return value && (value.english || value.romaji || value.native || value.title) || "";
  }).filter(Boolean);
  suppliedTitles.forEach(function (value) {
    if (!titles.some(function (other) { return aoNorm(other) === aoNorm(value); })) titles.push(String(value));
  });
  if (!titles.length) throw new Error("AniList title aliases unavailable");
  return { id: String(media.id), idMal: Number(media.idMal || 0), titles: titles.slice(0, 24) };
}
function aoMetaContent(html) {
  var tags = String(html || "").match(/<meta\b[^>]*>/gi) || [];
  for (var i = 0; i < tags.length; i++) {
    var tag = tags[i];
    if (!/\bname\s*=\s*["']ao-search-token["']/i.test(tag)) continue;
    var match = tag.match(/\bcontent\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
    if (match) return String(match[1] || match[2] || match[3] || "").trim();
  }
  return "";
}
var aoSearchToken = "";
var aoSearchTokenExpiresAt = 0;
async function aoGetSearchToken() {
  if (aoSearchToken && Date.now() < aoSearchTokenExpiresAt) return aoSearchToken;
  var response = await aoFetch(AO_BASE + "/", { headers: aoHeaders(AO_BASE + "/") }, 12000);
  var html = await response.text();
  var token = aoMetaContent(html);
  if (!token) throw new Error("AnimeOnsen search token missing from homepage");
  aoSearchToken = token;
  aoSearchTokenExpiresAt = Date.now() + 5 * 60 * 1000;
  return token;
}
async function aoSearch(title, searchToken) {
  var response = await aoFetch(AO_SEARCH + "/indexes/content/search", {
    method: "POST",
    headers: {
      "User-Agent": AO_UA,
      "Accept": "application/json, text/plain, */*",
      "Content-Type": "application/json",
      "Authorization": "Bearer " + searchToken,
      "Origin": AO_BASE,
      "Referer": AO_BASE + "/"
    },
    body: JSON.stringify({ q: title })
  }, 12000);
  var data = await aoJson(response, "search");
  return Array.isArray(data && data.hits) ? data.hits : [];
}
function aoRowTitleMatches(row, titles) {
  var values = [row && row.content_title, row && row.content_title_en, row && row.content_title_jp];
  var keys = values.map(aoNorm).filter(Boolean);
  return keys.some(function (key) {
    return titles.some(function (title) { return aoNorm(title) === key; });
  });
}
function aoDetailMalId(details) {
  var value = details && (details.mal_id != null ? details.mal_id : details.malId);
  var number = Number(value || 0);
  return Number.isFinite(number) && number > 0 ? number : 0;
}
function aoEpisodeKey(episodeMap, requestedEpisode) {
  if (!episodeMap || typeof episodeMap !== "object" || Array.isArray(episodeMap)) return "";
  var matches = Object.keys(episodeMap).filter(function (key) {
    var value = Number(key);
    return Number.isFinite(value) && Math.abs(value - requestedEpisode) < 0.0001;
  });
  return matches.length === 1 ? matches[0] : "";
}
async function aoFindEpisode(meta, requestedEpisode, context) {
  var token = await aoGetSearchToken();
  var candidates = [];
  var seen = {};
  var preferredMapping = context.providerMappings && context.providerMappings.animeonsen;
  if (preferredMapping && preferredMapping.contentId) {
    var mappedId = String(preferredMapping.contentId);
    candidates.push({ content_id: mappedId, content_title: meta.titles[0] });
    seen[mappedId] = true;
  }
  for (var i = 0; i < meta.titles.length && i < 8; i++) {
    var rows = await aoSearch(meta.titles[i], token);
    rows.forEach(function (row) {
      var contentId = String(row && row.content_id || "");
      if (!contentId || seen[contentId] || !aoRowTitleMatches(row, meta.titles)) return;
      seen[contentId] = true;
      candidates.push(row);
    });
  }
  if (!candidates.length) return null;

  var verified = [];
  for (var c = 0; c < candidates.length && c < 10; c++) {
    var contentId = String(candidates[c].content_id || "");
    if (!/^[A-Za-z0-9_-]{1,120}$/.test(contentId)) continue;
    try {
      var details = await aoJson(await aoApiRequest("/content/" + encodeURIComponent(contentId) + "/extensive"), "details");
      if (!details || String(details.content_id || details.contentId || "") !== contentId) continue;
      var mappedMalId = aoDetailMalId(details);
      if (meta.idMal > 0 && mappedMalId !== meta.idMal) continue;
      if (meta.idMal <= 0) {
        var detailTitle = aoNorm(details.content_title || details.content_title_en || "");
        if (!detailTitle || !meta.titles.some(function (title) { return aoNorm(title) === detailTitle; })) continue;
      }
      var episodeMap = await aoJson(await aoApiRequest("/content/" + encodeURIComponent(contentId) + "/episodes"), "episodes");
      var episodeKey = aoEpisodeKey(episodeMap, requestedEpisode);
      if (episodeKey) verified.push({ contentId: contentId, details: details, episodeMap: episodeMap, episodeKey: episodeKey });
    } catch (error) {
      console.log("[AnimeOnsen] candidate " + contentId + " failed verification: " + String(error && error.message || error));
    }
  }
  return verified.length === 1 ? verified[0] : null;
}
function aoAbsoluteUrl(value, base) {
  try { return new URL(String(value || ""), base).toString(); }
  catch (_) { return ""; }
}
function aoQuality(height) {
  var number = Number(height || 0);
  return [2160, 1440, 1080, 720, 480, 360, 240, 144].indexOf(number) >= 0 ? number + "p" : "Auto";
}
function aoHlsVariants(text, manifestUrl) {
  var lines = String(text || "").split(/\r?\n/);
  var result = [];
  for (var i = 0; i < lines.length; i++) {
    var line = lines[i].trim();
    if (line.indexOf("#EXT-X-STREAM-INF:") !== 0) continue;
    var resolution = (line.match(/(?:^|,)RESOLUTION=\d+x(\d+)/i) || [])[1];
    var next = "";
    for (var j = i + 1; j < lines.length; j++) {
      var value = lines[j].trim();
      if (value && value.charAt(0) !== "#") { next = value; break; }
    }
    if (!next) continue;
    var url = aoAbsoluteUrl(next, manifestUrl);
    if (!/^https:\/\//i.test(url)) continue;
    result.push({ url: url, quality: aoQuality(resolution) });
  }
  return result;
}
function aoCandidate(url, quality, type, context, subtitles) {
  if (!/^https:\/\//i.test(String(url || ""))) return null;
  return {
    name: "AnimeOnsen " + (quality || "Auto"),
    title: "AnimeOnsen " + (quality || "Auto"),
    url: String(url),
    quality: quality || "Auto",
    type: type,
    provider: AO_ID,
    headers: aoHeaders(AO_BASE + "/"),
    subtitles: subtitles || [],
    anilistId: String(context.anilistId),
    episodeNumber: Number(context.episodeNumber)
  };
}
function aoSubtitleTracks(videoData, context) {
  var metadata = videoData && videoData.metadata && videoData.metadata.subtitles || {};
  var urls = videoData && videoData.uri && videoData.uri.subtitles || {};
  if (!urls || typeof urls !== "object" || Array.isArray(urls)) return [];
  var preferred = String(context.preferredSubtitleLanguage || context.subtitleLanguage || "en-US").toLowerCase();
  return Object.keys(urls).map(function (key) {
    var url = String(urls[key] || "");
    var language = String(metadata[key] || "");
    if (!language || !/^https:\/\//i.test(url)) return null;
    return { url: url, lang: language, format: /\.ass(?:$|[?#])/i.test(url) ? "ass" : /\.srt(?:$|[?#])/i.test(url) ? "srt" : "vtt", _key: key };
  }).filter(Boolean).sort(function (a, b) {
    var aa = a._key.toLowerCase().indexOf(preferred) >= 0 || a.lang.toLowerCase() === preferred ? 1 : 0;
    var bb = b._key.toLowerCase().indexOf(preferred) >= 0 || b.lang.toLowerCase() === preferred ? 1 : 0;
    return bb - aa;
  }).map(function (track) { delete track._key; return track; });
}
async function aoResolveVideo(videoData, context, subtitles) {
  var streamUrl = String(videoData && videoData.uri && videoData.uri.stream || "");
  if (!/^https:\/\//i.test(streamUrl)) return [];
  var path = "";
  try { path = new URL(streamUrl).pathname.toLowerCase(); } catch (_) { return []; }
  var headers = aoHeaders(AO_BASE + "/");
  var output = [];
  if (/\.m3u8$/i.test(path)) {
    var response = await aoFetch(streamUrl, { headers: headers }, 15000);
    var body = await response.text();
    if (body.indexOf("#EXTM3U") < 0) return [];
    var variants = aoHlsVariants(body, streamUrl);
    if (variants.length) {
      variants.forEach(function (variant) {
        var candidate = aoCandidate(variant.url, variant.quality, "m3u8", context, subtitles);
        if (candidate) output.push(candidate);
      });
    } else {
      var mediaCandidate = aoCandidate(streamUrl, "Auto", "m3u8", context, subtitles);
      if (mediaCandidate) output.push(mediaCandidate);
    }
    return output;
  }
  var type = /\.mp4$/i.test(path) ? "mp4" : /\.mkv$/i.test(path) ? "mkv" : "";
  if (!type) {
    var head = await aoRawFetch(streamUrl, { method: "HEAD", headers: headers }, 10000);
    if (!head || !head.ok) return [];
    var contentType = String(head.headers && head.headers.get && head.headers.get("content-type") || "").toLowerCase();
    if (contentType.indexOf("application/vnd.apple.mpegurl") >= 0 || contentType.indexOf("application/x-mpegurl") >= 0) {
      var manifestResponse = await aoFetch(streamUrl, { headers: headers }, 15000);
      var manifestBody = await manifestResponse.text();
      if (manifestBody.indexOf("#EXTM3U") < 0) return [];
      var found = aoHlsVariants(manifestBody, streamUrl);
      if (found.length) found.forEach(function (variant) {
        var candidate = aoCandidate(variant.url, variant.quality, "m3u8", context, subtitles);
        if (candidate) output.push(candidate);
      });
      else {
        var directHls = aoCandidate(streamUrl, "Auto", "m3u8", context, subtitles);
        if (directHls) output.push(directHls);
      }
      return output;
    }
    if (contentType.indexOf("video/mp4") >= 0) type = "mp4";
    else if (contentType.indexOf("matroska") >= 0 || contentType.indexOf("video/x-matroska") >= 0) type = "mkv";
    else return [];
  } else {
    var headCheck = await aoRawFetch(streamUrl, { method: "HEAD", headers: headers }, 10000);
    if (!headCheck || !headCheck.ok) return [];
  }
  var fileCandidate = aoCandidate(streamUrl, "Auto", type, context, subtitles);
  if (fileCandidate) output.push(fileCandidate);
  return output;
}
async function getStreams(anilistId, mediaType, season, episode, extraArgs) {
  try {
    var context = aoContext(extraArgs);
    var id = String(anilistId || context.anilistId || "");
    var requestedEpisode = Number(episode || context.episodeNumber || 0);
    if (mediaType !== "anime" || !/^[1-9]\d*$/.test(id) || !Number.isFinite(requestedEpisode) || requestedEpisode <= 0) return [];
    var meta = await aoAniListMeta(id, context);
    var selected = await aoFindEpisode(meta, requestedEpisode, context);
    if (!selected) {
      console.log("[AnimeOnsen] no unique exact AniList/MAL episode match for " + id + " episode " + requestedEpisode);
      return [];
    }
    var videoData = await aoJson(await aoApiRequest(
      "/content/" + encodeURIComponent(selected.contentId) + "/video/" + encodeURIComponent(selected.episodeKey),
      15000
    ), "video");
    var subtitles = aoSubtitleTracks(videoData, context);
    var identity = { anilistId: id, episodeNumber: requestedEpisode };
    return await aoResolveVideo(videoData, identity, subtitles);
  } catch (error) {
    console.log("[AnimeOnsen] resolve failed: " + String(error && error.message || error));
    return [];
  }
}
if (typeof globalThis !== "undefined") globalThis.getStreams = getStreams;
if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    getStreams: getStreams,
    __test: {
      normalizeTitle: aoNorm,
      metaContent: aoMetaContent,
      episodeKey: aoEpisodeKey,
      quality: aoQuality,
      hlsVariants: aoHlsVariants
    }
  };
}
