import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const ids = ["animegg", "animenosub", "animeparadise", "animetake"];

function loadProvider(id, fetchImpl = async () => {
  throw new Error("Unexpected network request");
}) {
  const filename = path.join(root, "providers/anime", id + ".js");
  const source = fs.readFileSync(filename, "utf8");
  let proxyId = 0;
  const sandbox = {
    module: { exports: {} },
    console: { log() {}, warn() {}, error() {} },
    fetch: fetchImpl,
    setTimeout,
    clearTimeout,
    URL,
    URLSearchParams,
    Promise,
    Date,
    Number,
    String,
    Object,
    Array,
    RegExp,
    Error,
    Math,
    TextEncoder,
    TextDecoder,
    Uint8Array,
    ArrayBuffer,
    atob,
    btoa,
    RAW_HOST: {
      createAnimeMediaProxy(request) {
        proxyId += 1;
        const id = proxyId.toString(16).padStart(32, "0");
        return "http://127.0.0.1:8765/raw-anime/" + id + "?u=" + encodeURIComponent(request.url);
      },
      async resolveAnimeEmbed(request) {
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
  const context = vm.createContext(sandbox);
  vm.runInContext(source, context, { filename, timeout: 3000 });
  return { exports: context.module.exports, source, context };
}

function response(body, { status = 200, url = "" } = {}) {
  const text = typeof body === "string" ? body : JSON.stringify(body);
  return {
    ok: status >= 200 && status < 300,
    status,
    url,
    headers: { get() { return null; } },
    text: async () => text,
    json: async () => JSON.parse(text)
  };
}

test("AnimeGG, Animenosub, AnimeParadise and AnimeTake reject invalid AniList calls before networking", async () => {
  for (const id of ids) {
    const { exports, source } = loadProvider(id);
    assert.equal(typeof exports.getStreams, "function", id);
    new vm.Script(source, { filename: id + ".js" });
    assert.deepEqual(Array.from(await exports.getStreams("16498", "movie", 1, 1, {})), [], id + " wrong mediaType");
    assert.deepEqual(Array.from(await exports.getStreams("tmdb-777", "anime", 1, 1, {})), [], id + " invalid AniList ID");
    assert.deepEqual(Array.from(await exports.getStreams("16498", "anime", 1, 0, {})), [], id + " missing episode");
  }
});

test("AnimeGG parses Kotlin videoSources object literals without changing values", () => {
  const { exports } = loadProvider("animegg");
  const sources = exports.parseSources(
    'var videoSources = [{file:"https://cdn.example/1080.mp4",label:"1080p"},{file:"https://cdn.example/720.mp4",label:"720p"}];'
  );
  assert.equal(sources.length, 2);
  assert.equal(sources[0].file, "https://cdn.example/1080.mp4");
  assert.equal(sources[1].label, "720p");
});

test("AnimeGG preserves each Kotlin subbed/dubbed tab's language identity", async () => {
  const animeUrl = "https://www.animegg.org/anime/fixture";
  const episodeUrl = "https://www.animegg.org/episode/1";
  const { exports } = loadProvider("animegg", async (url) => {
    if (url === animeUrl) return response('<a class="anm_det_pop" href="/episode/1">Episode 1</a>', { url });
    if (url === episodeUrl) return response(
      '<div class="tab-pane" id="subbed-Animegg"><iframe src="https://player.example/sub"></iframe></div>' +
      '<div class="tab-pane" id="dubbed-Animegg"><iframe src="https://player.example/dub"></iframe></div>',
      { url }
    );
    if (url === "https://player.example/sub") return response('<script>var videoSources = [{file:"https://cdn.example/sub.mp4",label:"1080p"}];</script>', { url });
    if (url === "https://player.example/dub") return response('<script>var videoSources = [{file:"https://cdn.example/dub.mp4",label:"720p"}];</script>', { url });
    throw new Error("Unexpected AnimeGG request: " + url);
  });
  const streams = await exports.getStreams("16498", "anime", 1, 1, {
    title: "Fixture Anime",
    providerMappings: { animegg: { url: animeUrl } },
    preferredAudio: "sub"
  });
  assert.equal(streams.length, 2);
  assert.deepEqual(Array.from(streams.map((x) => x.language)), ["sub", "dub"]);
  assert.deepEqual(Array.from(streams.map((x) => x.quality)), ["1080p", "720p"]);
  assert.ok(streams[0].name.includes("[SUBBED]"));
  assert.ok(streams[1].name.includes("[DUBBED]"));
});

test("AnimeParadise maps the exact AniList episode, streamLink and subtitle tracks", async () => {
  const { exports } = loadProvider("animeparadise", async (url) => {
    if (url === "https://api.animeparadise.moe/anime/fixture-id") return response({ data: { id: "fixture-id" } }, { url });
    if (url === "https://api.animeparadise.moe/anime/fixture-id/episode") {
      return response({ data: [{ number: 1, uid: "episode-uid-1", origin: "origin-1" }] }, { url });
    }
    if (url === "https://api.animeparadise.moe/ep/episode-uid-1?origin=origin-1") {
      return response({
        data: { episode: {
          streamLink: "https://cdn.example/source/master.m3u8",
          subData: [
            { src: "https://subs.example/en.ass", label: "English", type: "ass" },
            { src: "https://subs.example/en.vtt", label: "English", type: "vtt" }
          ]
        } }
      }, { url });
    }
    if (url.startsWith("https://stream.animeparadise.moe/m3u8?url=")) {
      return response("#EXTM3U\n#EXTINF:8,\nsegment.ts", { url });
    }
    throw new Error("Unexpected AnimeParadise request: " + url);
  });
  const streams = await exports.getStreams("16498", "anime", 1, 1, {
    title: "Fixture Anime",
    providerMappings: { animeparadise: { id: "fixture-id" } },
    preferredAudio: "sub"
  });
  assert.equal(streams.length, 1);
  assert.equal(streams[0].provider, "animeparadise");
  assert.equal(streams[0].anilistId, "16498");
  assert.equal(streams[0].episodeNumber, 1);
  assert.match(streams[0].url, /^http:\/\/127\.0\.0\.1:8765\/raw-anime\//);
  assert.equal(streams[0].subtitles.length, 2);
  assert.equal(streams[0].subtitles[0].format, "ass");
  assert.equal(streams[0].subtitles[1].format, "vtt");
});

test("AnimeTake resolves a Kotlin Vidara redirect and binds native WebView streams to the episode", async () => {
  const animeUrl = "https://animetake.tv/anime/fixture";
  const episodeUrl = "https://animetake.tv/anime/fixture/episode-1";
  const redirectUrl = "https://animetake.tv/redirect/vidara-1";
  const finalEmbed = "https://vidara.example/embed/file-code";
  let nativeRequest;
  const { exports } = loadProvider("animetake", async (url) => {
    if (url === animeUrl) {
      return response('<div id="episodes-tab-pane"><div class="episodelist"><a href="/anime/fixture/episode-1"><span class="animename">Episode 1</span></a></div></div>', { url });
    }
    if (url === episodeUrl) {
      return response(
        '<button onclick="vid()">VID</button>' +
        `<script>function vid(){var x='<iframe src="${redirectUrl}"></iframe>';}</script>`,
        { url }
      );
    }
    if (url === redirectUrl) return response("redirect", { url: finalEmbed });
    throw new Error("Unexpected AnimeTake request: " + url);
  });
  const streams = await exports.getStreams("16498", "anime", 1, 1, {
    title: "Fixture Anime",
    providerMappings: { animetake: { url: animeUrl } },
    preferredAudio: "multi"
  });
  assert.equal(streams.length, 1);
  assert.equal(streams[0].provider, "animetake");
  assert.equal(streams[0].anilistId, "16498");
  assert.equal(streams[0].episodeNumber, 1);
  assert.equal(streams[0].type, "m3u8");
});

test("all four added adapters retain distinct provider IDs and episode identity fields", () => {
  const expected = {
    animegg: "AG_ID",
    animenosub: "AST_ID",
    animeparadise: "AP_ID",
    animetake: "AT_ID"
  };
  for (const id of ids) {
    const { source } = loadProvider(id);
    assert.match(source, new RegExp("(?:var|const|let)\\s+" + expected[id] + "\\s*=\\s*['\\\"]" + id + "['\\\"]"), id);
    assert.match(source, /episodeNumber/, id + " episode identity");
  }
});
