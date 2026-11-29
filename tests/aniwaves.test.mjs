import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const source = fs.readFileSync(path.join(root, "providers/anime/aniwaves.js"), "utf8");

function response(body, status = 200, contentType = "application/json") {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get(name) { return String(name).toLowerCase() === "content-type" ? contentType : ""; } },
    async text() { return typeof body === "string" ? body : JSON.stringify(body); },
    async json() { return typeof body === "string" ? JSON.parse(body) : body; }
  };
}
function setup(options = {}) {
  const calls = [];
  const search = '<div class="ani items"><div class="item"><a class="name" href="/watch/naruto">Naruto</a></div></div>';
  const detail = '<h1 class="title">Naruto</h1><div id="watch-main" data-id="123"></div>';
  const episodeList = '<div class="episodes"><ul><li><a href="#" data-num="1" data-ids="encodedServer123" data-sub="1">Episode 1</a></li></ul></div>';
  const serverList = '<div class="servers"><div class="type" data-type="sub"><ul><li data-link-id="preEncodedServerABC">Vidplay</li></ul></div></div>';
  const master = "#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=5000000,RESOLUTION=1920x1080\n1080/index.m3u8";
  const sandbox = {
    module: { exports: {} },
    URL,
    URLSearchParams,
    TextEncoder,
    TextDecoder,
    Uint8Array,
    ArrayBuffer,
    btoa,
    atob,
    console: { log() {}, warn() {}, error() {} },
    fetch: async (url, init = {}) => {
      const key = String(url);
      calls.push({ url: key, init });
      if (key === "https://graphql.anilist.co") {
        return response({ data: { Media: {
          id: 20,
          title: { english: "Naruto", romaji: "Naruto", native: "ナルト", userPreferred: "Naruto" },
          synonyms: ["NARUTO"]
        } } });
      }
      if (key.startsWith("https://aniwaves.ru/filter?keyword=")) return response(search, 200, "text/html");
      if (key === "https://aniwaves.ru/watch/naruto") return response(detail, 200, "text/html");
      if (key.startsWith("https://aniwaves.ru/ajax/episode/list/123?vrf=")) return response({ result: episodeList });
      if (key === "https://aniwaves.ru/ajax/server/list?servers=encodedServer123") return response({ result: serverList });
      if (key === "https://aniwaves.ru/ajax/sources?id=preEncodedServerABC&asi=0&autoPlay=0") {
        return response({ result: { url: "https://play.echovideo.ru/embed-0/video-123" } });
      }
      if (key === "https://play.echovideo.ru/embed-0/getSources?id=video-123") {
        return response({ sources: "https://cdn.example/master.m3u8", tracks: [
          { file: "https://cdn.example/en.vtt", label: "English", kind: "captions" },
          { file: "https://cdn.example/thumb.vtt", label: "Thumbnails", kind: "thumbnails" }
        ] });
      }
      if (key === "https://cdn.example/master.m3u8") return response(master, 200, "application/vnd.apple.mpegurl");
      throw new Error("Unexpected AniWaves fixture URL: " + key);
    }
  };
  vm.runInNewContext(source, sandbox, { filename: "aniwaves.js", timeout: 2000 });
  return { api: sandbox.module.exports, calls };
}

function rc4Base64(input, key) {
  const s = Array.from({ length: 256 }, (_, i) => i);
  let j = 0;
  for (let i = 0; i < 256; i++) {
    j = (j + s[i] + key.charCodeAt(i % key.length)) & 255;
    [s[i], s[j]] = [s[j], s[i]];
  }
  let i = 0; j = 0;
  let binary = "";
  for (let n = 0; n < input.length; n++) {
    i = (i + 1) & 255;
    j = (j + s[i]) & 255;
    [s[i], s[j]] = [s[j], s[i]];
    binary += String.fromCharCode(input.charCodeAt(n) ^ s[(s[i] + s[j]) & 255]);
  }
  return btoa(binary);
}

test("AniWaves resolves exact AniList episode through VRF, servers and EchoVideo HLS", async () => {
  const { api, calls } = setup();
  const videos = await api.getStreams("20", "anime", 1, 1, {});
  assert.equal(videos.length, 1);
  assert.equal(videos[0].provider, "aniwaves");
  assert.equal(videos[0].anilistId, "20");
  assert.equal(videos[0].episodeNumber, 1);
  assert.equal(videos[0].quality, "1080p");
  assert.equal(videos[0].url, "https://cdn.example/1080/index.m3u8");
  assert.ok(videos[0].subtitles.some((track) => track.lang === "English"));
  assert.equal(videos[0].subtitles.some((track) => track.lang === "Thumbnails"), false);
  assert.ok(calls.some((x) => x.url === "https://aniwaves.ru/ajax/sources?id=preEncodedServerABC&asi=0&autoPlay=0"));
});

test("AniWaves VRF matches the Kotlin RC4/Base64/URL encoding algorithm", () => {
  const sandbox = { module: { exports: {} }, console: { log() {} }, URL, TextEncoder, btoa };
  vm.runInNewContext(source, sandbox);
  assert.equal(sandbox.module.exports.__test.vrf("123"), encodeURIComponent(rc4Base64("123", "simple-hash")));
});

test("AniWaves parser handles nested server groups and direct source object shapes", () => {
  const sandbox = { module: { exports: {} }, console: { log() {} }, URL, TextEncoder, btoa };
  vm.runInNewContext(source, sandbox);
  const helpers = sandbox.module.exports.__test;
  const rows = helpers.servers('<div class="servers"><div class="type" data-type="dub"><ul><li data-link-id="abc">Vidplay</li></ul></div></div>', "/watch/naruto/episode/1");
  assert.equal(rows.length, 1);
  assert.equal(rows[0].type, "Dub");
  assert.equal(rows[0].id, "abc");
  assert.equal(helpers.sources({ streamUrl: "https://cdn.example/master.m3u8" }).streamUrl, "https://cdn.example/master.m3u8");
  assert.equal(helpers.quality("FHD"), "1080p");
  assert.equal(helpers.quality("mystery"), "Auto");
});

test("AniWaves invalid AniList requests fail closed before network access", async () => {
  const { api, calls } = setup();
  assert.deepEqual(Array.from(await api.getStreams("20", "movie", 1, 1, {})), []);
  assert.deepEqual(Array.from(await api.getStreams("bad", "anime", 1, 1, {})), []);
  assert.equal(calls.length, 0);
});
