import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const source = fs.readFileSync(path.join(root, "providers", "anime", "kickassanime.js"), "utf8");

function response(payload) {
  const body = JSON.stringify(payload);
  return {
    ok: true,
    status: 200,
    headers: { get() { return null; } },
    body,
    text: async () => body
  };
}

function loadProvider(fetchImpl) {
  const module = { exports: {} };
  const context = vm.createContext({
    module,
    exports: module.exports,
    URL,
    TextEncoder,
    TextDecoder,
    Uint8Array,
    ArrayBuffer,
    Promise,
    fetch: fetchImpl,
    console: { warn() {}, log() {}, error() {} },
    require(name) {
      assert.equal(name, "cheerio");
      return { load() { throw new Error("Cheerio must not be used for JSON catalogue endpoints"); } };
    }
  });
  context.globalThis = context;
  vm.runInContext(source, context, { timeout: 5_000, filename: "kickassanime.js" });
  return context.module.exports;
}

const callContext = {
  anilistId: "12345",
  mediaType: "anime",
  title: "One Piece",
  name: "One Piece",
  originalTitle: "One Piece",
  englishTitle: "One Piece",
  titles: ["One Piece"],
  translationMode: "sub"
};

function searchPayload() {
  return {
    result: [{
      slug: "one-piece-test",
      title: "One Piece",
      title_en: "One Piece",
      year: 1999,
      locales: ["ja-JP", "en-US"],
      poster: { hq: "one-piece-test-hq" }
    }]
  };
}

test("KickAssAnime catalogue returns independent exact SUB and DUB episode IDs", async () => {
  const requests = [];
  const provider = loadProvider(async url => {
    requests.push(String(url));
    if (String(url).includes("/api/fsearch")) return response(searchPayload());
    if (String(url).includes("/episodes")) {
      const parsed = new URL(String(url));
      const language = parsed.searchParams.get("lang");
      if (language === "ja-JP") {
        return response({
          pages: [{ number: 1 }],
          result: [
            { slug: "sub-ep-1", episode_number: 1, episode_string: "1", title: "Romance Dawn" },
            { slug: "sub-ep-2", episode_number: 2, episode_string: "2", title: "The Boy" }
          ]
        });
      }
      if (language === "en-US") {
        return response({
          pages: [{ number: 1 }],
          result: [
            { slug: "dub-ep-1", episode_number: 1, episode_string: "1", title: "Romance Dawn" },
            { slug: "dub-ep-3", episode_number: 3, episode_string: "3", title: "Morgan vs Luffy" }
          ]
        });
      }
    }
    throw new Error("Unexpected request: " + url);
  });

  const result = await provider.getAnimeCatalogue("12345", callContext);
  assert.equal(result.providerId, "kickassanime");
  assert.equal(result.anilistId, 12345);
  assert.equal(result.animeId, "one-piece-test");
  assert.match(result.posterUrl, /image\/poster\/one-piece-test-hq\.webp$/);
  assert.equal(result.availabilityKnown.sub, true);
  assert.equal(result.availabilityKnown.dub, true);
  assert.equal(result.subEpisodes, 2);
  assert.equal(result.dubEpisodes, 2);
  assert.deepEqual(
    Array.from(result.episodesByMode.sub, item => [item.number, item.providerEpisodeId]),
    [["1", "ep-1-sub-ep-1"], ["2", "ep-2-sub-ep-2"]]
  );
  assert.deepEqual(
    Array.from(result.episodesByMode.dub, item => [item.number, item.providerEpisodeId]),
    [["1", "ep-1-dub-ep-1"], ["3", "ep-3-dub-ep-3"]]
  );
  assert.ok(requests.some(url => url.includes("lang=ja-JP")));
  assert.ok(requests.some(url => url.includes("lang=en-US")));
});

test("KickAssAnime keeps a failed language catalogue unknown instead of inventing zero", async () => {
  const provider = loadProvider(async url => {
    if (String(url).includes("/api/fsearch")) return response(searchPayload());
    if (String(url).includes("lang=ja-JP")) {
      return response({
        pages: [{ number: 1 }],
        result: [{ slug: "sub-ep-1", episode_number: 1, episode_string: "1", title: "Romance Dawn" }]
      });
    }
    if (String(url).includes("lang=en-US")) throw new Error("simulated DUB endpoint failure");
    throw new Error("Unexpected request: " + url);
  });

  const result = await provider.getAnimeCatalogue("12345", callContext);
  assert.equal(result.availabilityKnown.sub, true);
  assert.equal(result.availabilityKnown.dub, false);
  assert.equal(result.subEpisodes, 1);
  assert.equal(result.dubEpisodes, null);
  assert.equal(result.episodesByMode.sub.length, 1);
  assert.equal(result.episodesByMode.dub.length, 0);
});
