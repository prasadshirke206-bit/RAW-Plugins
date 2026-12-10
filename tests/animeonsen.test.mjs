import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const filename = path.join(root, "providers", "anime", "animeonsen.js");
const source = fs.readFileSync(filename, "utf8");

function loadProvider(fetchMock, callContext = {}) {
  const module = { exports: {} };
  const context = vm.createContext({
    module,
    exports: module.exports,
    fetch: fetchMock,
    URL,
    TextEncoder,
    TextDecoder,
    console: { log() {}, warn() {}, error() {} },
    Promise,
    Set,
    Object,
    Array,
    String,
    Number,
    Math,
    encodeURIComponent,
    decodeURIComponent
  });
  context.globalThis = context;
  context.__CALL_ARGS__ = callContext;
  vm.runInContext(source, context, { timeout: 5_000, filename });
  return module.exports;
}

test("AnimeOnsen rejects missing host-issued bearer without making a request", async () => {
  let calls = 0;
  const provider = loadProvider(async () => { calls++; throw new Error("network should not run"); });
  const result = await provider.getStreams("123", "anime", 1, 3, {
    anilistId: "123", episode: 3, title: "Blue Archive"
  });
  assert.deepEqual(Array.from(result), []);
  assert.equal(calls, 0);
  assert.doesNotMatch(source, /client[_-]?secret|clientSecret/i);
});

test("AnimeOnsen resolves only the exact requested episode and returns only advertised subtitles", async () => {
  const requested = [];
  const provider = loadProvider(async (url, options) => {
    const parsed = new URL(url);
    requested.push(parsed.pathname);
    assert.equal(options.headers.Authorization, "Bearer test-token");
    if (parsed.pathname === "/v4/search/Blue%20Archive") {
      return { ok: true, json: async () => ({ result: [{
        content_id: "onsen-42",
        content_title_en: "Blue Archive",
        content_title: "Blue Archive"
      }] }) };
    }
    if (parsed.pathname === "/v4/content/onsen-42/episodes") {
      return { ok: true, json: async () => ({ "1": {}, "3": {} }) };
    }
    if (parsed.pathname === "/v4/content/onsen-42/video/3") {
      return { ok: true, json: async () => ({
        uri: {
          stream: "https://cdn.example.test/blue-archive/episode-3.m3u8",
          subtitles: {
            en: "https://cdn.example.test/subs/episode-3-en.srt",
            ja: "https://cdn.example.test/subs/episode-3-ja.ass"
          }
        },
        metadata: { subtitles: { en: "English" } }
      }) };
    }
    throw new Error("Unexpected endpoint: " + parsed.pathname);
  });
  const result = await provider.getStreams("123", "anime", 1, 3, {
    anilistId: "123",
    episode: 3,
    title: "Blue Archive",
    animeOnsenBearerToken: "Bearer test-token"
  });
  assert.equal(result.length, 1);
  assert.equal(result[0].anilistId, "123");
  assert.equal(result[0].episodeNumber, 3);
  assert.equal(result[0].url, "https://cdn.example.test/blue-archive/episode-3.m3u8");
  assert.deepEqual(Array.from(result[0].subtitles).map(item => item.lang), ["en"]);
  assert.ok(requested.includes("/v4/content/onsen-42/video/3"));
  assert.ok(!requested.some(path => path.endsWith("/video/1") || path.endsWith("/video/2")));
});

test("AnimeOnsen omits a lane when the exact episode is absent from its episode map", async () => {
  const requested = [];
  const provider = loadProvider(async url => {
    const parsed = new URL(url);
    requested.push(parsed.pathname);
    if (parsed.pathname === "/v4/search/Blue%20Archive") {
      return { ok: true, json: async () => ({ result: [{
        content_id: "onsen-42", content_title_en: "Blue Archive", content_title: "Blue Archive"
      }] }) };
    }
    if (parsed.pathname === "/v4/content/onsen-42/episodes") {
      return { ok: true, json: async () => ({ "1": {}, "3": {} }) };
    }
    throw new Error("Video endpoint must not be called for missing episode");
  });
  const result = await provider.getStreams("123", "anime", 1, 2, {
    anilistId: "123",
    episode: 2,
    title: "Blue Archive",
    animeOnsenBearerToken: "Bearer test-token"
  });
  assert.deepEqual(Array.from(result), []);
  assert.ok(!requested.some(path => path.includes("/video/")));
});
