/*
 * Anikage — RAW QuickJS anime provider ported from the original Kotlin source.
 * Preserves browse/detail/episode/server/source flow, server ordering, proxy
 * token semantics, HLS qualities and subtitles. It skips known hosts which
 * require the native local HLS relay because QuickJS cannot provide that relay.
 */
var ANIKAGE_ID = "anikage";
var ANIKAGE_SITE = "https://anikage.cc";
var ANIKAGE_API = "https://anikage.cc/api/media";
var ANIKAGE_PROXY = "https://og.bakayaro.live";
var ANIKAGE_HEADERS = {
  "User-Agent": "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
  "Accept": "application/json, text/plain, */*",
  "Origin": ANIKAGE_SITE,
  "Referer": ANIKAGE_SITE + "/"
};
// Kotlin Anikage uses rateLimit(3). Schedule request starts at no more than 3/sec.
var AK_REQUEST_QUEUE = Promise.resolve();
var AK_LAST_REQUEST_START = 0;
function akScheduleRequest() {
  var scheduled = AK_REQUEST_QUEUE.then(async function () {
    var wait = 334 - (Date.now() - AK_LAST_REQUEST_START);
    if (wait > 0) await new Promise(function (resolve) { setTimeout(resolve, wait); });
    AK_LAST_REQUEST_START = Date.now();
  });
  AK_REQUEST_QUEUE = scheduled.catch(function () {});
  return scheduled;
}


async function rawResolveUniversalEmbed(provider, embedUrl, label, language, anilistId, episodeNumber, pageUrl, headers, fallbackSubtitles) {
  var host = typeof globalThis !== "undefined" ? globalThis.RAW_HOST : null;
  if (!host || typeof host.resolveAnimeEmbed !== "function") { console.log("[" + provider + "] UniversalExtractor route requires a RAW host capability"); return []; }
  var id = String(anilistId || ""), ep = Number(episodeNumber || 0);
  if (!/^[1-9]\d*$/.test(id) || !Number.isFinite(ep) || ep <= 0 ||
      !/^https:\/\//i.test(String(embedUrl || "")) || !/^https:\/\//i.test(String(pageUrl || ""))) return [];
  var safeHeaders = {};
  var allowed = ["user-agent", "accept", "accept-language", "origin"];
  Object.keys(headers || {}).forEach(function (key) {
    if (allowed.indexOf(String(key).toLowerCase()) >= 0) safeHeaders[key] = String(headers[key]);
  });
  try {
    var result = await host.resolveAnimeEmbed({
      capability: "raw.anime.webview-stream", version: 1, provider: provider,
      anilistId: id, episodeNumber: ep, embedUrl: String(embedUrl), pageUrl: String(pageUrl),
      headers: safeHeaders, timeoutMs: 15000
    });
    if (!result || result.status !== "resolved" || String(result.anilistId) !== id ||
        Number(result.episodeNumber) !== ep || !Array.isArray(result.streams)) return [];
    var subtitles = (Array.isArray(result.subtitles) ? result.subtitles : []).concat(
      Array.isArray(fallbackSubtitles) ? fallbackSubtitles : []
    ).filter(function (item) {
      return item && /^http:\/\/127\.0\.0\.1:\d+\/raw-anime\/[a-f0-9]+(?:\/dash\/[a-f0-9]+)?\?/i.test(String(item.url || ""));
    });
    return result.streams.map(function (stream) {
      var url = String(stream && stream.url || "");
      var protocol = String(stream && stream.protocol || "").toLowerCase();
      if (!/^http:\/\/127\.0\.0\.1:\d+\/raw-anime\/[a-f0-9]+(?:\/dash\/[a-f0-9]+)?\?/i.test(url) ||
          (protocol !== "hls" && protocol !== "dash" && protocol !== "mp4")) return null;
      var title = String(label || provider || "Anime stream");
      return { name:title, title:title, url:url, quality:"Auto",
        type:protocol === "hls" ? "m3u8" : protocol === "dash" ? "mpd" : "mp4", provider:provider,
        language:language || "multi", headers:{}, subtitles:subtitles,
        anilistId:id, episodeNumber:ep };
    }).filter(Boolean);
  } catch (error) {
    console.log("[" + provider + "] native WebView resolution failed: " + String(error && error.message || error));
    return [];
  }
}
function akContext() { return (typeof globalThis !== "undefined" && globalThis.__CALL_ARGS__) || {}; }
function akTimeout(p, ms) {
  var timer;
  return Promise.race([p, new Promise(function (_, reject) { timer = setTimeout(function () { reject(new Error("Anikage timeout")); }, ms || 10000); })])
    .then(function (v) { clearTimeout(timer); return v; }, function (e) { clearTimeout(timer); throw e; });
}
async function akFetch(url, options, timeout) { await akScheduleRequest(); var res = await akTimeout(fetch(url, options || {}), timeout || 10000); if (!res || !res.ok) throw new Error("Anikage HTTP " + (res ? res.status : "network")); return res; }
async function akJson(url, options, timeout) { return await (await akFetch(url, options, timeout)).json(); }
function akNorm(s) { var x = String(s || "").toLowerCase(); if (x.normalize) x = x.normalize("NFKC"); return x.replace(/[^a-z0-9]+/g, " ").trim(); }
async function akMeta(id, context) {
  var supplied = [].concat(context.title || [], context.titles || [], context.aliases || []);
  if (supplied.length) return { id: String(id), titles: supplied.map(function (x) { return typeof x === "string" ? x : (x && (x.english || x.romaji || x.native)) || ""; }).filter(Boolean), idMal: context.idMal || context.malId || 0 };
  var q = "query ($id: Int) { Media(id: $id, type: ANIME) { id idMal title { english romaji native userPreferred } synonyms } }";
  var res = await akJson("https://graphql.anilist.co", { method: "POST", headers: { "Content-Type": "application/json", "Accept": "application/json" }, body: JSON.stringify({ query: q, variables: { id: Number(id) } }) }, 12000);
  var m = res && res.data && res.data.Media; if (!m || String(m.id) !== String(id)) throw new Error("AniList ID mismatch");
  return { id: String(m.id), idMal: m.idMal || 0, titles: [m.title && m.title.english, m.title && m.title.romaji, m.title && m.title.native, m.title && m.title.userPreferred].concat(m.synonyms || []).filter(Boolean) };
}
function akMatch(items, meta) {
  // The API exposes an AniList ID on browse records; prefer that stable mapping over title aliases.
  var direct = (items || []).filter(function (item) {
    return item && String(item.anilistId || item.aniListId || "") === String(meta.id);
  });
  if (direct.length === 1) return direct[0];
  if (direct.length > 1) return null;
  var aliases = {}; (meta.titles || []).forEach(function (t) { aliases[akNorm(t)] = true; });
  var matches = (items || []).filter(function (item) { var t = item && item.title || {}; return [t.english, t.romaji, t.native, t.userPreferred].some(function (x) { return !!aliases[akNorm(x)]; }); });
  return matches.length === 1 ? matches[0] : null;
}
function akCandidate(url, name, quality, type, lang, subtitles, headers) {
  if (!url || !/^https:\/\//i.test(url)) return null;
  return { name: "Anikage | " + name, title: name, url: url, quality: quality || "Auto", type: type || "m3u8", provider: ANIKAGE_ID, language: lang || undefined, headers: headers || ANIKAGE_HEADERS, subtitles: subtitles || [] };
}
function akServerProviderId(server) { return String(server && (server.providerId || server.id) || ""); }
function akServerSubTypes(server) {
  var values = server && Array.isArray(server.subTypes) ? server.subTypes : [];
  return values.length ? values.map(function (value) { return String(value).toLowerCase(); }) : ["sub", "dub"];
}
function akQuality(h) { var n = Number(h || 0); if (n >= 2160) return "2160p"; if (n >= 1440) return "1440p"; if (n >= 1080) return "1080p"; if (n >= 720) return "720p"; if (n >= 480) return "480p"; if (n >= 360) return "360p"; if (n >= 240) return "240p"; if (n >= 144) return "144p"; return "Auto"; }
function akAbs(base, value) { try { return new URL(value, base).toString(); } catch (_) { return value; } }
var ANIKAGE_PROXY_CACHE = null;
async function akGetProxyUrl() {
  if (ANIKAGE_PROXY_CACHE) return ANIKAGE_PROXY_CACHE;
  var proxy = ANIKAGE_PROXY;
  try {
    var html = await (await akFetch(ANIKAGE_SITE, { headers: ANIKAGE_HEADERS }, 6500)).text();
    var match = html.match(/["']?PUBLIC_PROXY_URL["']?\s*:\s*["']([^"']+)["']/i);
    if (match && match[1]) {
      var candidate = new URL(match[1]);
      if (candidate.protocol === "https:" && candidate.host && !candidate.username && !candidate.password) {
        proxy = candidate.toString().replace(/\/+$/, "");
      }
    }
  } catch (error) {
    console.log("[Anikage] dynamic proxy discovery failed; using Kotlin-compatible fallback: " + String(error && error.message || error));
  }
  ANIKAGE_PROXY_CACHE = proxy.replace(/\/+$/, "");
  return ANIKAGE_PROXY_CACHE;
}
function akResolveProxy(value, isM3u8, proxyBase) {
  if (!value) return "";
  var v = String(value).trim();
  if (/^https?:\/\//i.test(v)) return v;
  var base = String(proxyBase || ANIKAGE_PROXY).replace(/\/+$/, "");
  if (/^\/(stream|m3u8|hls)\//i.test(v)) return base + v;
  if (/^(stream|m3u8|hls)\//i.test(v)) return base + "/" + v;
  return base + "/" + (isM3u8 ? "m3u8/" : "stream/") + v.replace(/^\/+/, "");
}
async function akNativeHls(url, label, lang, subtitles, headers, stripMode) {
  var host = typeof globalThis !== "undefined" ? globalThis.RAW_HOST : null;
  if (!host || typeof host.createAnimeMediaProxy !== "function") {
    console.log("[Anikage] HLS requires RAW native identity-bound media-proxy capability");
    return [];
  }
  try {
    // Validate the provider's observed response before it is offered to MPV.
    var manifestBody = await (await akFetch(url, { headers: headers || ANIKAGE_HEADERS }, 10000)).text();
    if (manifestBody.replace(/^\uFEFF/, "").trimStart().indexOf("#EXTM3U") !== 0) {
      console.log("[Anikage] source URL did not return an HLS playlist");
      return [];
    }
    var options = { rewriteManifests: true };
    if (stripMode) options.stripMode = stripMode;
    var localUrl = String(host.createAnimeMediaProxy({
      url: url,
      headers: headers || ANIKAGE_HEADERS,
      options: options
    }) || "");
    if (!/^http:\/\/127\.0\.0\.1:\d+\/raw-anime\/[a-f0-9]{32}\?u=/i.test(localUrl)) return [];
    var nativeSubtitles = (subtitles || []).map(function (track) {
      if (!track || !/^https:\/\//i.test(String(track.url || ""))) return null;
      try {
        var subtitleUrl = String(host.createAnimeMediaProxy({
          url: track.url,
          headers: headers || ANIKAGE_HEADERS,
          options: {}
        }) || "");
        if (!/^http:\/\/127\.0\.0\.1:\d+\/raw-anime\/[a-f0-9]{32}\?u=/i.test(subtitleUrl)) return null;
        return { url: subtitleUrl, lang: track.lang || "Subtitle" };
      } catch (_) { return null; }
    }).filter(Boolean);
    var title = String(label || "Anikage stream");
    return [{ name: title, title: title, url: localUrl, quality: "Auto", type: "m3u8", provider: ANIKAGE_ID,
      language: lang || undefined, headers: {}, subtitles: nativeSubtitles }];
  } catch (error) {
    console.log("[Anikage] native HLS proxy failed: " + String(error && error.message || error));
    return [];
  }
}

async function akNativeNekoHls(url, label, lang, subtitles, headers) {
  return await akNativeHls(url, label, lang, subtitles, headers, "anikage-png");
}

async function akHls(url, label, lang, subtitles, headers) {
  return await akNativeHls(url, label, lang, subtitles, headers, null);
}

async function akMegaPlayVideos(label, embedUrl, lang) {
  try {
    var embedHost = new URL(embedUrl).origin;
    var page = await (await akFetch(embedUrl, {
      headers: Object.assign({}, ANIKAGE_HEADERS, { "Referer": ANIKAGE_SITE + "/" })
    }, 10000)).text();
    var match = page.match(/data-id=["']?(\d+)/i) || page.match(/<title>\s*File\s+(\d+)/i);
    if (!match) return [];
    var requestHeaders = Object.assign({}, ANIKAGE_HEADERS, {
      "Referer": embedUrl,
      "X-Requested-With": "XMLHttpRequest"
    });
    var sourcesUrl = new URL(embedHost + "/stream/getSources");
    sourcesUrl.searchParams.append("id", match[1]);
    sourcesUrl.searchParams.append("id", match[1]);
    var data = await akJson(sourcesUrl.toString(), {
      headers: requestHeaders
    }, 10000);
    var master = data && data.sources && data.sources.file;
    if (!master || !/^https:\/\//i.test(master)) return [];
    var subtitles = (data.tracks || []).filter(function (track) {
      var kind = String(track && track.kind || "").toLowerCase();
      return track && track.file && (kind === "captions" || kind === "subtitles");
    }).map(function (track) {
      return /^https:\/\//i.test(track.file) ? { url: track.file, lang: track.label || "Subtitle" } : null;
    }).filter(Boolean);
    var streamHeaders = Object.assign({}, ANIKAGE_HEADERS, { "Referer": embedHost + "/" });
    var videos = await akHls(master, label, lang, subtitles, streamHeaders);
    if (videos.length) return videos;
    // Kotlin's MegaPlayExtractor preserves the observed master URL as an Auto
    // candidate when playlist inspection fails; do the same, without inventing variants.
    var fallback = akCandidate(master, label + " - Auto", "Auto", "m3u8", lang, subtitles, streamHeaders);
    return fallback ? [fallback] : [];
  } catch (error) {
    console.log("[Anikage] MegaPlay embed failed: " + String(error && error.message || error));
    return [];
  }
}

async function akVibePlayerVideos(label, embedUrl, lang) {
  try {
    var embedOrigin = new URL(embedUrl).origin;
    var html = await (await akFetch(embedUrl, {
      headers: Object.assign({}, ANIKAGE_HEADERS, { "Referer": ANIKAGE_SITE + "/" })
    }, 10000)).text();
    var master = (html.match(/const\s+src\s*=\s*["']([^"']+\.m3u8[^"']*)["']/i) || [, ""])[1] ||
      (html.match(/https?:\/\/[^"'\s<>]+\.m3u8[^"'\s<>]*/i) || [, ""])[0];
    if (!master) return [];
    var subtitles = [];
    try {
      var sub = new URL(embedUrl).searchParams.get("sub");
      if (sub && /^https:\/\//i.test(sub)) subtitles.push({ url: sub, lang: "English" });
    } catch (_) {}
    var streamHeaders = Object.assign({}, ANIKAGE_HEADERS, { "Referer": embedOrigin + "/" });
    return await akHls(master, label, lang, subtitles, streamHeaders);
  } catch (error) {
    console.log("[Anikage] VibePlayer embed failed: " + String(error && error.message || error));
    return [];
  }
}

async function akResolveEmbed(label, embedUrl, lang, anilistId, episodeNumber) {
  if (!embedUrl || !/^https:\/\//i.test(embedUrl)) return [];
  if (/megaplay\.buzz|vidtube\.site/i.test(embedUrl)) {
    return await akMegaPlayVideos(label, embedUrl, lang);
  }
  if (/flixcloud|rabbit|megacloud/i.test(embedUrl)) {
    return await rawResolveUniversalEmbed(ANIKAGE_ID, embedUrl, label, lang,
      anilistId, episodeNumber, ANIKAGE_SITE + "/", ANIKAGE_HEADERS, []);
  }
  return await akVibePlayerVideos(label, embedUrl, lang);
}

async function getStreams(anilistId, mediaType, season, episode, extraArgs) {
  try {
    var context = Object.assign({}, akContext(), extraArgs || {});
    if (mediaType !== "anime") return [];
    var id = String(anilistId || context.anilistId || context.aniListId || ""), ep = Number(episode || context.episodeNumber || context.episode || 0);
    if (!/^\d+$/.test(id) || Number(id) <= 0 || !Number.isFinite(ep) || ep <= 0) return [];
    var meta = await akMeta(id, context), mapped = context.providerMappings && context.providerMappings.anikage, slug = "";
    console.log("[Anikage] resolve start AniList=" + id + " episode=" + ep + " aliases=" + meta.titles.length);
    if (mapped) slug = String(typeof mapped === "object" ? mapped.slug || mapped.id || "" : mapped);
    if (!slug) {
      // Search AniList title aliases concurrently; serial alias requests caused
      // avoidable 20-30s waits when one spelling or edge was slow.
      // Try canonical AniList aliases serially. The Kotlin client rate-limits to 3 requests/sec,
      // and parallel alias searches were producing HTTP 429 responses on device.
      for (var ti = 0; ti < Math.min(meta.titles.length, 4) && !slug; ti++) {
        var title = meta.titles[ti];
        try {
          var page = await akJson(ANIKAGE_API + "/anime/browse?q=" + encodeURIComponent(title) + "&sort=popularity&page=1&limit=25&adult=false", { headers: ANIKAGE_HEADERS }, 6500);
          var item = akMatch(page && page.data || [], meta);
          if (item && item.slug) slug = String(item.slug);
        } catch (error) {
          console.log("[Anikage] title search failed for alias " + ti + ": " + String(error && error.message || error));
        }
      }
    }
    if (!slug) { console.log("[Anikage] no unique exact AniList title mapping for " + id); return []; }
    var episodes = await akJson(ANIKAGE_API + "/anime/" + encodeURIComponent(slug) + "/episodes", { headers: ANIKAGE_HEADERS }, 8000);
    if (!Array.isArray(episodes)) { console.log("[Anikage] episode endpoint returned a non-list for " + slug); return []; }
    var epItem = episodes.find(function (x) { return Number(x.number) === ep; });
    if (!epItem) { console.log("[Anikage] episode " + ep + " missing for " + slug + "; available=" + episodes.length); return []; }
    var epNum = String(epItem.number);
    var serverData = await akJson(ANIKAGE_API + "/anime/" + encodeURIComponent(slug) + "/episodes/" + encodeURIComponent(epNum) + "/servers", { headers: ANIKAGE_HEADERS }, 10000);
    var servers = serverData && serverData.servers || [];
    if (!servers.length) { console.log("[Anikage] no servers returned for " + slug + " episode " + ep); return []; }
    console.log("[Anikage] matched slug=" + slug + " episode=" + ep + " servers=" + servers.length);
    var preferredAudio = String(context.preferredAudio || "sub").toLowerCase();
    var audioOrder = preferredAudio === "dub" ? ["dub", "sub"] : ["sub", "dub"];
    var availableTypes = {};
    servers.forEach(function (s) { akServerSubTypes(s).forEach(function (x) { availableTypes[x] = true; }); });
    var types = audioOrder.filter(function (x) { return availableTypes[x]; });
    // Resolve each server/language source independently. This keeps slow servers
    // from serially blocking better mirrors and makes the plugin's work bounded.
    var proxyBase = await akGetProxyUrl();
    var sourceTasks = [];
    for (var si = 0; si < servers.length; si++) {
      var server = servers[si];
      if (!server || !akServerProviderId(server)) continue;
      var typesForServer = akServerSubTypes(server);
      for (var li = 0; li < types.length; li++) {
        var lang = types[li];
        if (typesForServer.indexOf(lang) < 0) continue;
        sourceTasks.push((async function (selectedServer, selectedLang) {
          try {
            var sourceUrl = ANIKAGE_API + "/anime/" + encodeURIComponent(slug) + "/episodes/" + encodeURIComponent(epNum) +
              "/sources?provider=" + encodeURIComponent(akServerProviderId(selectedServer)) + "&lang=" + encodeURIComponent(selectedLang);
            var data = await akJson(sourceUrl, { headers: ANIKAGE_HEADERS }, 7000);
            var labels = {};
            (data.embeds || []).forEach(function (item) {
              if (item && item.url && item.server) labels[item.url] = item.server;
            });
            (data.embedOptions || []).forEach(function (item) {
              if (item && item.url && item.label) labels[item.url] = item.label;
            });
            var subtitles = (data.subtitles || []).filter(function (s) {
              var kind = String(s && s.kind || "").toLowerCase();
              return !kind || kind === "captions" || kind === "subtitles";
            }).map(function (s) {
              var raw = s && (s.file || s.url);
              if (!raw) return null;
              var u = akResolveProxy(raw, false, proxyBase);
              if (!u) return null;
              if (u.indexOf(".vtt") < 0 && u.indexOf("?") < 0) u += "?ext=.vtt";
              return /^https:\/\//i.test(u) ? { url: u, lang: s.label || "English" } : null;
            }).filter(Boolean);
            var local = [];
            (data.sources || []).forEach(function (src) {
              if (!src) return;
              var rawUrl = String(src.url || "").trim();
              var embedUrl = String(src.embedUrl || "").trim();
              var isM3u8 = src.isM3U8 === true;
              var full = rawUrl ? akResolveProxy(rawUrl, isM3u8, proxyBase) : "";
              var host = (full.match(/^https?:\/\/([^/]+)/i) || [,""])[1].toLowerCase();
              if (["vivibebe.site", "echovideo.to", "krussdomi.com"].some(function (h) {
                return host === h || host.endsWith("." + h);
              })) {
                console.log("[Anikage] source requires native local HLS relay: " + host);
                return;
              }
              var displayLabel = embedUrl && labels[embedUrl] || src.server || src.quality || "Auto";
              var providerId = akServerProviderId(selectedServer);
              var label = providerId.replace(/^./, function (c) { return c.toUpperCase(); }) +
                " - " + selectedLang.toUpperCase() + " - " + displayLabel;
              var streamHeaders = Object.assign({}, ANIKAGE_HEADERS, { "Referer": ANIKAGE_SITE + "/" });
              if (full && /^https:\/\//i.test(full)) {
                if (isM3u8) {
                  local.push({ _url: full, _label: label, _lang: selectedLang, _subs: subtitles, _headers: streamHeaders,
                    _nativePng: providerId.toLowerCase() === "neko" });
                } else {
                  var direct = akCandidate(full, label, src.quality || "Auto", "mp4", selectedLang, subtitles, streamHeaders);
                  if (direct) local.push(direct);
                }
              }
              if (embedUrl && /^https:\/\//i.test(embedUrl)) {
                local.push({ _embed: embedUrl, _label: label, _lang: selectedLang });
              }
            });
            return local;
          } catch (error) {
            console.log("[Anikage] source lookup failed: " + String(error && error.message || error));
            return [];
          }
        })(server, lang));
      }
    }

    var taskResults = await Promise.all(sourceTasks);
    var sourceEntries = [];
    for (var tr = 0; tr < taskResults.length; tr++) {
      for (var ti = 0; ti < taskResults[tr].length; ti++) sourceEntries.push(taskResults[tr][ti]);
    }

    var hlsTasks = sourceEntries.map(async function (entry) {
      if (!entry) return [];
      if (entry._embed) return await akResolveEmbed(entry._label, entry._embed, entry._lang, id, ep);
      if (!entry._url) return [entry];
      try {
        return entry._nativePng
          ? await akNativeNekoHls(entry._url, entry._label, entry._lang, entry._subs, entry._headers)
          : await akHls(entry._url, entry._label, entry._lang, entry._subs, entry._headers);
      } catch (error) {
        console.log("[Anikage] HLS playlist failed: " + String(error && error.message || error));
        return [];
      }
    });
    var hlsResults = await Promise.all(hlsTasks);
    var final = [];
    for (var hi = 0; hi < hlsResults.length; hi++) {
      for (var hj = 0; hj < hlsResults[hi].length; hj++) final.push(hlsResults[hi][hj]);
    }
    var dedup = {};
    console.log("[Anikage] resolved " + final.length + " candidate(s) before dedupe for AniList=" + id + " episode=" + ep);
    return final.filter(function (c) {
      if (!c || !c.url || dedup[c.url]) return false;
      dedup[c.url] = true;
      return true;
    }).map(function (c) {
      c.anilistId = id;
      c.episodeNumber = ep;
      return c;
    });
  } catch (e) { console.log("[Anikage] " + String(e && e.message || e)); return []; }
}
if (typeof globalThis !== "undefined") globalThis.getStreams = getStreams;
if (typeof module !== "undefined" && module.exports) module.exports = { getStreams: getStreams };
