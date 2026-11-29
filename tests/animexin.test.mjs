import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const source = fs.readFileSync(path.join(root, "providers/anime/animexin.js"), "utf8");

function response(body, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    async text() { return typeof body === "string" ? body : JSON.stringify(body); },
    async json() { return typeof body === "string" ? JSON.parse(body) : body; }
  };
}
function setup() {
  const calls = [];
  const encoded = btoa('<iframe src="https://dood.example/e/demo123"></iframe>');
  const search = '<article><a class="tip" href="/anime/naruto/"><div class="tt">Naruto</div></a></article>';
  const details = '<h1 class="entry-title">Naruto</h1>';
  const episodes = '<div class="eplister"><ul><li><a href="/anime/naruto/episode-1"><span class="epl-num">1</span></a></li></ul></div>';
  const player = '<ul class="mirror"><li><a data-em="' + encoded + '">Dood</a></li></ul>';
  const sandbox = {
    module: { exports: {} },
    URL,
    URLSearchParams,
    TextEncoder,
    TextDecoder,
    Uint8Array,
    ArrayBuffer,
    atob,
    btoa,
    console: { log() {}, warn() {}, error() {} },
    RAWAnimeExtractors: {
      async dood(url, options) {
        return [{
          name: options.labelPrefix + " Doodstream mirror",
          title: options.labelPrefix + " Doodstream mirror",
          url: "https://cdn.example/video.mp4",
          quality: "Auto",
          type: "mp4",
          provider: options.provider,
          headers: {},
          subtitles: [],
          anilistId: options.anilistId,
          episodeNumber: options.episodeNumber
        }];
      }
    },
    fetch: async (url, init = {}) => {
      calls.push({ url: String(url), init });
      if (String(url) === "https://graphql.anilist.co") {
        return response({ data: { Media: {
          id: 20,
          title: { english: "Naruto", romaji: "Naruto", native: "ナルト", userPreferred: "Naruto" },
          synonyms: ["NARUTO"]
        } } });
      }
      if (String(url).startsWith("https://animexin.dev/page/1/")) return response(search);
      if (String(url) === "https://animexin.dev/anime/naruto/") return response(details);
      if (String(url) === "https://animexin.dev/anime/naruto/episode-1") return response(player);
      throw new Error("Unexpected AnimeXin fixture URL: " + url);
    }
  };
  vm.runInNewContext(source, sandbox, { filename: "animexin.js", timeout: 2000 });
  return { api: sandbox.module.exports, calls };
}

test("AnimeXin maps AniList title and exact episode to the original mirror resolver", async () => {
  const { api, calls } = setup();
  const videos = await api.getStreams("20", "anime", 1, 1, {});
  assert.equal(videos.length, 1);
  assert.equal(videos[0].provider, "animexin");
  assert.equal(videos[0].anilistId, "20");
  assert.equal(videos[0].episodeNumber, 1);
  assert.equal(videos[0].url, "https://cdn.example/video.mp4");
  assert.ok(calls.some((x) => x.url === "https://animexin.dev/anime/naruto/episode-1"));
});

test("AnimeXin fails closed when the site episode list has no exact requested episode", async () => {
  const { api, calls } = setup();
  const videos = await api.getStreams("20", "anime", 1, 9, {});
  assert.deepEqual(Array.from(videos), []);
  assert.equal(calls.some((x) => x.url.endsWith("/anime/naruto/episode-1")), false);
});

test("AnimeXin canonical quality mapping never invents a resolution", () => {
  const sandbox = { module: { exports: {} }, console: { log() {} }, URL };
  vm.runInNewContext(source, sandbox);
  assert.equal(sandbox.module.exports.__test.quality(1080), "1080p");
  assert.equal(sandbox.module.exports.__test.quality(900), "Auto");
  assert.equal(sandbox.module.exports.__test.normalize("NARUTO!"), "naruto");
});

test("AnimeXin rejects invalid invocation before network requests", async () => {
  const { api, calls } = setup();
  assert.deepEqual(Array.from(await api.getStreams("20", "movie", 1, 1, {})), []);
  assert.deepEqual(Array.from(await api.getStreams("bad", "anime", 1, 1, {})), []);
  assert.equal(calls.length, 0);
});
