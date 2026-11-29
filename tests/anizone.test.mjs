import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const source = fs.readFileSync(path.join(root, "providers/anime/anizone.js"), "utf8");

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
  const item = { slug: "1", url: "/anime/naruto/episode/1", title_list: { "1": "Enter Naruto", "5": "Enter Naruto" } };
  const rawItems = JSON.stringify(options.items || [item]).replace(/"/g, "&quot;");
  const detail = '<main><div wire:snapshot="{}" x-data="items: JSON.parse(\'' + rawItems + '\')"></div></main>' +
    '<h1>Naruto</h1><div id="watch-main" data-id="200"></div>';
  const xdata = "vidstackPlayer({config: JSON.parse('{&quot;src&quot;:&quot;https://cdn.example/master.m3u8&quot;,&quot;subtitles&quot;:[{&quot;file&quot;:&quot;https://cdn.example/en.vtt&quot;,&quot;title&quot;:&quot;English&quot;}]}')})";
  const episodePage = '<main><div wire:snapshot="{}"></div><script data-csrf="csrf-token"></script></main>' +
    '<button wire:click="setVideo(0)" disabled><div class="text-lg">Default</div></button>' +
    '<div x-data="' + xdata + '"></div>';
  const hls = "#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=5000000,RESOLUTION=1920x1080\n1080.m3u8";
  const sandbox = {
    module: { exports: {} },
    URL,
    URLSearchParams,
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
      if (key.startsWith("https://anizone.to/anime?search=")) {
        return response('<a href="/anime/naruto">Naruto</a>', 200, "text/html");
      }
      if (key === "https://anizone.to/anime/naruto") return response(detail, 200, "text/html");
      if (key === "https://anizone.to/anime/naruto/episode/1") return response(episodePage, 200, "text/html");
      if (key === "https://cdn.example/master.m3u8") return response(hls, 200, "application/vnd.apple.mpegurl");
      throw new Error("Unexpected AniZone fixture URL: " + key);
    }
  };
  vm.runInNewContext(source, sandbox, { filename: "anizone.js", timeout: 2000 });
  return { api: sandbox.module.exports, calls };
}

test("AniZone resolves an exact AniList episode through Livewire page and Vidstack HLS", async () => {
  const { api, calls } = setup();
  const videos = await api.getStreams("20", "anime", 1, 1, {});
  assert.equal(videos.length, 1);
  assert.equal(videos[0].provider, "anizone");
  assert.equal(videos[0].anilistId, "20");
  assert.equal(videos[0].episodeNumber, 1);
  assert.equal(videos[0].quality, "1080p");
  assert.equal(videos[0].url, "https://cdn.example/1080.m3u8");
  assert.ok(videos[0].subtitles.some((track) => track.lang === "English"));
  assert.ok(calls.some((x) => x.url === "https://anizone.to/anime/naruto/episode/1"));
});

test("AniZone fails closed when exact episode data is absent", async () => {
  const { api, calls } = setup({ items: [{ slug: "2", url: "/anime/naruto/episode/2", title_list: {} }] });
  const videos = await api.getStreams("20", "anime", 1, 1, {});
  assert.deepEqual(Array.from(videos), []);
  assert.equal(calls.some((x) => x.url.includes("/episode/1")), false);
});

test("AniZone source parser supports direct, file-object and quality-keyed shapes", () => {
  const sandbox = { module: { exports: {} }, console: { log() {} }, URL };
  vm.runInNewContext(source, sandbox);
  const parse = sandbox.module.exports.__test.sources;
  assert.equal(parse({ sources: "https://cdn.example/a.m3u8" })[0].url, "https://cdn.example/a.m3u8");
  assert.equal(parse({ sources: { file: "https://cdn.example/a.mp4" } })[0].url, "https://cdn.example/a.mp4");
  assert.equal(parse({ sources: { "1080p": ["https://cdn.example/a.m3u8"] } })[0].url, "https://cdn.example/a.m3u8");
  assert.equal(sandbox.module.exports.__test.quality(900), "Auto");
});

test("AniZone rejects invalid invocation before network access", async () => {
  const { api, calls } = setup();
  assert.deepEqual(Array.from(await api.getStreams("20", "movie", 1, 1, {})), []);
  assert.deepEqual(Array.from(await api.getStreams("bad", "anime", 1, 1, {})), []);
  assert.equal(calls.length, 0);
});
