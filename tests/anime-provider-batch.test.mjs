import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import path from "node:path";
import { webcrypto } from "node:crypto";

function response(body, { status = 200, url = "", headers = {} } = {}) {
  const raw = typeof body === "string" ? body : JSON.stringify(body);
  return {
    ok: status >= 200 && status < 300,
    status,
    url,
    headers: { get(name) { return headers[String(name).toLowerCase()] || headers[name] || null; } },
    async text() { return raw; },
    async json() { return typeof body === "string" ? JSON.parse(body) : body; }
  };
}
function loadProvider(file, fetchImpl) {
  const proxyCalls = [];
  const nativeCalls = [];
  const fetchCalls = [];
  const logs = [];
  let nextId = 0;
  const sandbox = {
    module: { exports: {} },
    console: { log(...args) { logs.push(args.join(" ")); }, warn(...args) { logs.push(args.join(" ")); }, error(...args) { logs.push(args.join(" ")); } },
    fetch: async (url, init = {}) => { fetchCalls.push({ url: String(url), method: init.method || "GET" }); return fetchImpl(String(url), init); },
    setTimeout,
    clearTimeout,
    URL,
    URLSearchParams,
    TextEncoder,
    TextDecoder,
    crypto: webcrypto,
    Uint8Array,
    ArrayBuffer,
    Promise,
    Date,
    Math,
    JSON,
    Object,
    Array,
    String,
    Number,
    RegExp,
    Error,
    Map,
    Set,
    btoa(value) { return Buffer.from(value, "binary").toString("base64"); },
    atob(value) { return Buffer.from(value, "base64").toString("binary"); },
    RAW_HOST: {
      createAnimeMediaProxy(request) {
        proxyCalls.push(request);
        nextId += 1;
        const id = nextId.toString(16).padStart(32, "0");
        return "http://127.0.0.1:8765/raw-anime/" + id + "?u=" + encodeURIComponent(request.url);
      },
      async resolveAnimeEmbed(request) {
        nativeCalls.push(request);
        return {
          status: "resolved",
          anilistId: request.anilistId,
          episodeNumber: request.episodeNumber,
          streams: [{
            url: "http://127.0.0.1:8765/raw-anime/" + "f".repeat(32) + "?u=" + encodeURIComponent("https://cdn.example/master.m3u8"),
            protocol: "hls"
          }],
          subtitles: [{
            url: "http://127.0.0.1:8765/raw-anime/" + "e".repeat(32) + "?u=" + encodeURIComponent("https://cdn.example/en.vtt"),
            lang: "English",
            format: "vtt"
          }]
        };
      }
    }
  };
  sandbox.global = sandbox;
  const context = vm.createContext(sandbox);
  const source = fs.readFileSync(new URL("../" + file, import.meta.url), "utf8");
  vm.runInContext(source, context, { filename: file });
  return { getStreams: context.module.exports.getStreams, proxyCalls, nativeCalls, fetchCalls, logs, context };
}
const ctx = {
  title: "Fixture Anime",
  titles: ["Fixture Anime"],
  englishTitle: "Fixture Anime",
  romajiTitle: "Fixture Anime",
  anilistId: "16498",
  preferredAudio: "sub",
  preferredSubtitle: "en"
};

test("AnimeOnsen maps AniList title and exact episode through OAuth/search/API and native HLS relay", async () => {
  const { getStreams, proxyCalls } = loadProvider("providers/anime/animeonsen.js", async (url, init) => {
    if (url === "https://www.animeonsen.xyz") return response('<meta name="ao-search-token" content="search-token">', { url });
    if (url === "https://auth.animeonsen.xyz/oauth/token") return response({ access_token: "oauth-token", expires_in: 3600 }, { url });
    if (url === "https://search.animeonsen.xyz/indexes/content/search") return response({ hits: [{ content_id: 321, content_title: "Fixture Anime" }] }, { url });
    if (url === "https://api.animeonsen.xyz/v4/content/321/episodes") return response({ "1": { id: 1 } }, { url });
    if (url === "https://api.animeonsen.xyz/v4/content/321/video/1") return response({
      uri: { stream: "https://cdn.example/master.m3u8", subtitles: { "en-US": "https://cdn.example/en.vtt" } },
      metadata: { subtitles: { "en-US": "English" } }
    }, { url });
    if (url === "https://cdn.example/master.m3u8") return response("#EXTM3U\n#EXT-X-STREAM-INF:RESOLUTION=1920x1080\n1080.m3u8\n#EXT-X-STREAM-INF:RESOLUTION=1280x720\n720.m3u8", { url });
    throw new Error("Unexpected AnimeOnsen request " + url);
  });
  const streams = await getStreams("16498", "anime", 1, 1, ctx);
  assert.equal(streams.length, 2);
  assert.equal(streams[0].quality, "1080p");
  assert.equal(streams[0].anilistId, "16498");
  assert.equal(streams[0].episodeNumber, 1);
  assert.match(streams[0].url, /^http:\/\/127\.0\.0\.1:8765\/raw-anime\//);
  assert.equal(streams[0].subtitles[0].format, "vtt");
  assert.equal(proxyCalls.length, 3);
});

test("AnimeWorld India resolves exact season episode and Mystream HLS session", async () => {
  const { getStreams, proxyCalls, logs } = loadProvider("providers/anime/animeworldindia.js", async (url, init) => {
    if (url.startsWith("https://anime-world.co/advanced-search/")) {
      return response('<div class="col-span-1"><a href="/anime/fixture"><img src="/cover.jpg"><div class="font-medium line-clamp-2 mb-3">Fixture Anime</div></a></div></div>', { url });
    }
    if (url === "https://anime-world.co/anime/fixture") {
      return response('var season_list = [{"episodes":{"all":[{"id":101,"metadata":{"number":"1"}}]}}]; var season_label = "Season";', { url });
    }
    if (url === "https://anime-world.co/wp-json/kiranime/v1/episode?id=101") {
      return response('{"players":[{"type":"stream","url":"https://mystream.example/watch/abc","language":"english","server":"Mystream"}],"noplayer":[]}', { url });
    }
    if (url === "https://mystream.example/watch/abc") {
      return response('<script>sniff("stream", "stream-code-1");</script>', { url, headers: { "set-cookie": "PHPSESSID=abc123; Path=/; HttpOnly" } });
    }
    if (url === "https://mystream.example/m3u8/stream-code-1/master.txt?s=1&cache=1") {
      return response("#EXTM3U\n#EXT-X-STREAM-INF:RESOLUTION=1920x1080\n1080.m3u8", { url });
    }
    throw new Error("Unexpected AnimeWorld India request " + url + " " + (init.method || "GET"));
  });
  const streams = await getStreams("16498", "anime", 1, 1, ctx);
  assert.equal(streams.length, 1);
  assert.equal(streams[0].quality, "1080p");
  assert.equal(streams[0].language, "english");
  assert.equal(proxyCalls.length, 1);
  assert.equal(proxyCalls[0].headers.Cookie, "PHPSESSID=abc123");
});

async function encryptAesCbc(value,keyText,ivText){
 const key=await webcrypto.subtle.importKey("raw",new TextEncoder().encode(keyText),{name:"AES-CBC"},false,["encrypt"]);
 const encrypted=await webcrypto.subtle.encrypt({name:"AES-CBC",iv:new TextEncoder().encode(ivText)},key,new TextEncoder().encode(value));
 return Buffer.from(new Uint8Array(encrypted)).toString("base64");
}

test("AnimeXin follows the Kotlin AnimeStream API and decrypts Vidstreaming AES-CBC sources", async () => {
 const base="https://anime.uniquestream.net",embed="https://vidstreaming.example/streaming.php?id=source-id";
 const iv="1234567890123456",secret="2345678901234567",decryptKey="3456789012345678";
 const dataValue=await encryptAesCbc("token=unused&vrf=fixture",secret,iv);
 const encryptedPayload=await encryptAesCbc(JSON.stringify({source:[{file:"https://cdn.example/1080.mp4",label:"1080p",type:"mp4"}]}),decryptKey,iv);
 const {getStreams,proxyCalls,fetchCalls,logs}=loadProvider("providers/anime/animexin.js",async(url)=>{
  if(url===base+"/api/v1/series/series-1")return response({seasons:[{content_id:"season-1",season_number:1,episode_count:1}],url});
  if(url===base+"/api/v1/season/season-1/episodes?limit=20&page=1")return response([{content_id:"episode-1",episode_number:1}],{url});
  if(url===base+"/api/v1/episode/episode-1/media/hls/ja-JP")return response({hls:{locale:"ja-JP",playlist:embed},versions:{hls:[]}},{url});
  if(url===embed)return response(
   '<div class="wrapper container-'+iv+'"></div>'+
   '<body class="container-'+secret+'"></body>'+
   '<div class="videocontent videocontent-'+decryptKey+'"></div>'+
   '<script data-value="'+dataValue+'"></script>',
   {url}
  );
  if(url.startsWith("https://vidstreaming.example/encrypt-ajax.php?")){
   const parsed=new URL(url);
   assert.equal(parsed.searchParams.get("alias"),"source-id");
   assert.equal(parsed.searchParams.get("vrf"),"fixture");
   return response({data:encryptedPayload},{url});
  }
  throw new Error("Unexpected AnimeXin request: "+url);
 });
 const streams=await getStreams("16498","anime",1,1,{
  title:"Fixture Anime",titles:["Fixture Anime"],providerMappings:{animexin:{contentId:"series-1"}},preferredAudio:"sub"
 });
 assert.equal(streams.length,1,logs.join("\n"));
 assert.equal(streams[0].provider,"animexin");
 assert.equal(streams[0].anilistId,"16498");
 assert.equal(streams[0].episodeNumber,1);
 assert.equal(streams[0].quality,"1080p");
 assert.equal(streams[0].type,"mp4");
 assert.match(streams[0].url,/^http:\/\/127\.0\.0\.1:8765\/raw-anime\//);
 assert.ok(fetchCalls.some(x=>x.url===base+"/api/v1/series/series-1"));
 assert.ok(fetchCalls.some(x=>x.url===embed));
 assert.equal(proxyCalls.length,1);
});


test("AnimeToki selects a Cloud/Drive file by episode and creates native range proxy", async () => {
  const { getStreams, proxyCalls } = loadProvider("providers/anime/animetoki.js", async (url, init) => {
    if (url === "https://animetoki.com/?s=Fixture%20Anime") {
      return response('<li class="post-item"><h2 class="post-title"><a href="/fixture">Fixture Anime</a></h2></li>', { url });
    }
    if (url === "https://animetoki.com/fixture") {
      return response('<a class="shortc-button" href="https://cloud.animetoki.com/folder">Sub</a>', { url });
    }
    if (url.startsWith("https://cloud.animetoki.com/") && init.method === "POST") {
      return response({ node_index: "node-1", files: [{ id: "file-1", name: "Fixture Anime Episode 1.mp4", mimeType: "video/mp4" }] }, { url });
    }
    throw new Error("Unexpected AnimeToki request " + url);
  });
  const streams = await getStreams("16498", "anime", 1, 1, ctx);
  assert.equal(streams.length, 1);
  assert.equal(streams[0].type, "mp4");
  assert.equal(streams[0].episodeNumber, 1);
  assert.equal(proxyCalls.length, 1);
  assert.match(proxyCalls[0].url, /cloud\.animetoki\.com\/\?a=download/);
});

test("AniZone resolves exact episode through Livewire page state and Vidstack HLS", async () => {
  const searchHtml = '<div class="ani items"><div class="item"><a href="/anime/fixture"><span x-text="AnimeTitle">Fixture Anime</span></a><div x-data="animeDict: JSON.parse(\'{\\\"fixture\\\":{\\\"1\\\":\\\"Fixture Anime\\\",\\\"5\\\":\\\"Fixture Anime\\\"}}\'), anmSlug: \'fixture\'"></div></div></div>';
  const episodeItems = '<div x-data="items: JSON.parse(\'[{\\u0022slug\\u0022:\\u00221\\u0022,\\u0022url\\u0022:\\u0022/episode/1\\u0022,\\u0022title_list\\u0022:{}}]\')"></div>';
  const player = '<div x-data="vidstackPlayer: JSON.parse(\'{\\u0022src\\u0022:\\u0022https://media.example/master.m3u8\\u0022,\\u0022subtitles\\u0022:[]}\')"></div>';
  const { getStreams, proxyCalls, logs, fetchCalls } = loadProvider("providers/anime/anizone.js", async (url) => {
    if (url === "https://anizone.to/anime?search=fixture%20anime&sort=title-asc") return response(searchHtml, { url });
    if (url === "https://anizone.to/anime/fixture") return response(episodeItems, { url });
    if (url === "https://anizone.to/episode/1") {
      return response('<button wire:click="setVideo(0)" disabled><div class="text-lg">Vidstack</div></button>' + player, { url });
    }
    if (url === "https://media.example/master.m3u8") return response("#EXTM3U\n#EXT-X-STREAM-INF:RESOLUTION=1280x720\n720.m3u8", { url });
    throw new Error("Unexpected AniZone request " + url);
  });
  const streams = await getStreams("16498", "anime", 1, 1, ctx);
  assert.equal(streams.length, 1, JSON.stringify({ logs, fetchCalls }));
  assert.equal(streams[0].quality, "720p");
  assert.equal(streams[0].anilistId, "16498");
  assert.equal(proxyCalls.length, 1);
});

test("AniZone follows every Livewire cursor page and retries a 419 with refreshed token/snapshot", async () => {
  const animeUrl = "https://anizone.to/anime/fixture";
  const initialHtml = String.raw`<main><div wire:snapshot="snapshot-0"></div></main>
    <script data-csrf="csrf-0"></script>
    <div x-data="items: JSON.parse('[{\u0022slug\u0022:\u00221\u0022,\u0022url\u0022:\u0022/anime/fixture/episode/1\u0022,\u0022title_list\u0022:{\u00221\u0022:\u0022One\u0022},\u0022summary\u0022:\u0022contains \u0022quoted\u0022 text\u0022}]'), nextCursor: 'cursor-1'">
      <div x-intersect="loadMore"></div>
    </div>`;
  const calls = [];
  let updateCount = 0;
  const { context } = loadProvider("providers/anime/anizone.js", async (url, init = {}) => {
    calls.push({ url: String(url), method: init.method || "GET", body: init.body || "" });
    if (String(url) === animeUrl && init.method !== "POST") {
      return response('<main><div wire:snapshot="snapshot-1"></div></main><script data-csrf="csrf-1"></script>', { url });
    }
    if (String(url) === "https://anizone.to/livewire/update" && init.method === "POST") {
      updateCount += 1;
      const payload = JSON.parse(init.body);
      if (updateCount === 1) {
        assert.equal(payload.token, "csrf-0");
        assert.equal(payload.components[0].snapshot, "snapshot-0");
        assert.equal(payload.components[0].calls[0].method, "loadPage");
        assert.deepEqual(payload.components[0].calls[0].params, ["cursor-1"]);
        return response("expired", { status: 419, url: String(url) });
      }
      assert.equal(payload.token, "csrf-1");
      assert.equal(payload.components[0].snapshot, "snapshot-1");
      return response({
        components: [{
          snapshot: "snapshot-2",
          effects: {
            html: '<ul><li><a href="/anime/fixture/episode/2">Episode 2</a></li></ul>',
            dispatches: [{
              name: "items-loaded",
              params: {
                items: [{ slug: "2", url: "/anime/fixture/episode/2", title_list: { "1": "Two" } }],
                nextCursor: "",
                hasMore: false
              }
            }]
          }
        }] }, { url: String(url) });
    }
    throw new Error("Unexpected AniZone request: " + url);
  });
  const found = await context.module.exports.episodeList(initialHtml, animeUrl);
  assert.deepEqual(found.items.map((x) => x.number), [1, 2]);
  assert.equal(found.items[0].url, animeUrl + "/episode/1");
  assert.equal(found.items[1].url, animeUrl + "/episode/2");
  assert.equal(updateCount, 2);
  assert.equal(calls.filter((x) => x.method === "GET" && x.url === animeUrl).length, 1);
});

test("AniWaves signs episode AJAX with Kotlin simple-hash RC4 and proxies EchoVideo HLS", async () => {
  const { getStreams, proxyCalls, logs, fetchCalls } = loadProvider("providers/anime/aniwaves.js", async (url) => {
    if (url === "https://aniwaves.tv/filter?keyword=fixture%20anime") {
      return response('<div class="ani items"><div class="item"><a class="name" href="/watch/fixture">Fixture Anime</a></div></div>', { url });
    }
    if (url === "https://aniwaves.tv/watch/fixture") return response('<div id="watch-main" data-id="42"></div>', { url });
    if (url.startsWith("https://aniwaves.tv/ajax/episode/list/42?vrf=")) {
      return response({ result: '<a data-num="1" data-ids="server-id"></a>' }, { url });
    }
    if (url === "https://aniwaves.tv/ajax/server/list?servers=server-id") {
      return response({ result: '<div class="servers"><div class="type" data-type="sub"><ul><li data-link-id="link-1">Vidplay</li></ul></div></div>' }, { url });
    }
    if (url === "https://aniwaves.tv/ajax/sources?id=link-1&asi=0&autoPlay=0") {
      return response({ result: { url: "https://play.echovideo.ru/embed-1/vid123" } }, { url });
    }
    if (url === "https://play.echovideo.ru/embed-1/getSources?id=vid123") {
      return response({ sources: { streamUrl: "https://cdn.example/master.m3u8" }, tracks: [{ file: "https://subs.example/en.vtt", label: "English", kind: "captions" }] }, { url });
    }
    if (url === "https://cdn.example/master.m3u8") {
      return response("#EXTM3U\n#EXT-X-STREAM-INF:RESOLUTION=1920x1080\n1080.m3u8", { url });
    }
    throw new Error("Unexpected AniWaves request " + url);
  });
  const streams = await getStreams("16498", "anime", 1, 1, ctx);
  assert.equal(streams.length, 1, JSON.stringify({ logs, fetchCalls }));
  assert.equal(streams[0].quality, "1080p");
  assert.equal(streams[0].subtitles.length, 1);
  assert.equal(streams[0].subtitles[0].format, "vtt");
  assert.equal(proxyCalls.length, 2);
  assert.deepEqual(JSON.parse(JSON.stringify(proxyCalls[1].options)), {
    rewriteManifests: true,
    decodeNumericHls: true,
    appendEndList: true
  });
  assert.equal(proxyCalls[0].url, "https://subs.example/en.vtt");
});


test("AnimePahe maps API anime/episode sessions and delegates Kwik playback to native WebView", async () => {
  const base = "https://animepahe.test";
  const { getStreams, nativeCalls } = loadProvider("providers/anime/animepahe.js", async (url) => {
    if (url.startsWith(base + "/api?m=search&q=")) {
      return response({ items: [{ id: 321, session: "anime-session", title: "Fixture Anime" }] }, { url });
    }
    if (url === base + "/api?m=release&id=anime-session&sort=episode_asc&page=1") {
      return response({ current_page: 1, last_page: 1, items: [{ anime_id: 321, session: "episode-session", episode_number: 1 }] }, { url });
    }
    if (url === base + "/play/anime-session/episode-session") {
      return response('<div id="resolutionMenu"><button data-src="https://kwik.cx/e/fixture">Kwik · 1080p eng</button></div>', { url });
    }
    throw new Error("Unexpected AnimePahe request " + url);
  });
  const streams = await getStreams("16498", "anime", 1, 1, {
    ...ctx,
    providerMappings: { animepahe: { baseUrl: base } }
  });
  assert.equal(nativeCalls.length, 1);
  assert.equal(nativeCalls[0].provider, "animepahe");
  assert.equal(nativeCalls[0].anilistId, "16498");
  assert.equal(nativeCalls[0].episodeNumber, 1);
  assert.equal(nativeCalls[0].embedUrl, "https://kwik.cx/e/fixture");
  assert.equal(streams.length, 1);
  assert.equal(streams[0].quality, "1080p");
  assert.equal(streams[0].language, "English");
});

test("AniWave AnikotoTheme flow falls back across Kotlin mirrors and uses native image-wrapper HLS relay", async () => {
  const base = "https://aniwave.cz";
  const { getStreams, proxyCalls } = loadProvider("providers/anime/aniwave.js", async (url) => {
    if (url === "https://animewave.to/filter?keyword=Fixture%20Anime&page=1") throw new Error("first mirror offline");
    if (url === base + "/filter?keyword=Fixture%20Anime&page=1") {
      return response('<a href="/watch/fixture">Fixture Anime</a>', { url });
    }
    if (url === base + "/watch/fixture") return response('<div data-id="site-id-1"></div>', { url });
    if (url.startsWith(base + "/ajax/episode/list/site-id-1?vrf=")) {
      return response({ result: '<a data-num="1" data-ids="server-1"></a>' }, { url });
    }
    if (url === base + "/ajax/server/list?servers=server-1") {
      return response({ result: '<div class="type" data-type="Sub"><ul><li data-link-id="link-1">HD</li></ul></div>' }, { url });
    }
    if (url === base + "/ajax/server?get=link-1") {
      return response({ result: { url: "https://cdn.example/aniwave-master.m3u8" } }, { url });
    }
    if (url === "https://cdn.example/aniwave-master.m3u8") {
      return response("#EXTM3U\n#EXT-X-TARGETDURATION:8\n#EXTINF:8,\nsegment.ts", { url });
    }
    throw new Error("Unexpected AniWave request " + url);
  });
  const streams = await getStreams("16498", "anime", 1, 1, ctx);
  assert.equal(streams.length, 1);
  assert.equal(streams[0].provider, "aniwave");
  assert.equal(streams[0].anilistId, "16498");
  assert.equal(streams[0].episodeNumber, 1);
  assert.match(streams[0].url, /^http:\/\/127\.0\.0\.1:8765\/raw-anime\//);
  assert.equal(proxyCalls.length, 1);
  assert.equal(proxyCalls[0].url, "https://cdn.example/aniwave-master.m3u8");
  assert.equal(proxyCalls[0].options.stripMode, "aniwave-image");
});

test("AV1Encodes resolves the requested season episode and binds native hoster streams to AniList identity", async () => {
  const base = "https://av1.test";
  const download = base + "/download/fixture/1/1920%20x%201080/episode1.mp4";
  const { getStreams, nativeCalls } = loadProvider("providers/anime/av1encodes.js", async (url) => {
    if (url === base + "/search?q=fixture%20anime&page=1") {
      return response('<a href="/anime/fixture">Fixture Anime</a>', { url });
    }
    if (url === base + "/anime/fixture") return response('<div data-season="1"></div>', { url });
    if (url === base + "/episodes/fixture/1/1920%20x%201080") {
      return response([{ num: 1, href: download }], { url });
    }
    if (url === download) return response('<iframe id="anime-video-player" src="https://embed.example/player/123"></iframe>', { url });
    if (url === "https://embed.example/player/123") return response("hoster player page", { url });
    throw new Error("Unexpected AV1Encodes request " + url);
  });
  const streams = await getStreams("16498", "anime", 1, 1, {
    ...ctx,
    providerMappings: { av1encodes: { baseUrl: base } }
  });
  assert.equal(nativeCalls.length, 1);
  assert.equal(nativeCalls[0].provider, "av1encodes");
  assert.equal(nativeCalls[0].anilistId, "16498");
  assert.equal(nativeCalls[0].episodeNumber, 1);
  assert.equal(nativeCalls[0].embedUrl, "https://embed.example/player/123");
  assert.equal(streams.length, 1);
  assert.equal(streams[0].quality, "1080p");
});
