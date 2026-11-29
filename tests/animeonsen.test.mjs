import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const filename = path.join(root, "providers/anime/animeonsen.js");
const source = fs.readFileSync(filename, "utf8");
const BASE = "https://www.animeonsen.xyz";
const API = "https://api.animeonsen.xyz/v4";
const SEARCH = "https://search.animeonsen.xyz/indexes/content/search";
const VIDEO = "https://cdn.animeonsen.xyz/sample/master.m3u8";

function response(value, status = 200, headers = {}) {
  const body = typeof value === "string" ? value : JSON.stringify(value);
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (name) => headers[String(name).toLowerCase()] || null },
    text: async () => body,
    json: async () => JSON.parse(body)
  };
}

function loadProvider(fetchImpl, logs = []) {
  const sandbox = {
    module: { exports: {} },
    console: { log: (...args) => logs.push(args.join(" ")), warn() {}, error() {} },
    fetch: fetchImpl,
    setTimeout,
    clearTimeout,
    URL,
    URLSearchParams,
    TextEncoder,
    TextDecoder,
    atob,
    btoa
  };
  vm.runInNewContext(source, sandbox, { filename, timeout: 4000 });
  return sandbox.module.exports;
}

function buildSuccessfulFetch(calls) {
  return async (url, options = {}) => {
    const u = String(url);
    calls.push({ url: u, options });
    if (u === "https://graphql.anilist.co") {
      return response({ data: { Media: {
        id: 16498,
        idMal: 12345,
        title: { english: "Sample Show", romaji: "Sample Show", native: "サンプル", userPreferred: "Sample Show" },
        synonyms: ["Sample Alias"]
      } } });
    }
    if (u === BASE + "/") {
      return response('<html><head><meta name="ao-search-token" content="search-token-1"></head></html>');
    }
    if (u === "https://auth.animeonsen.xyz/oauth/token") {
      assert.equal(options.method, "POST");
      assert.match(options.body, /grant_type=client_credentials/);
      return response({ access_token: "api-token-1", expires_in: 300 });
    }
    if (u === SEARCH) {
      assert.equal(options.method, "POST");
      assert.equal(options.headers.Authorization, "Bearer search-token-1");
      assert.ok(["Sample Show", "サンプル", "Sample Alias"].includes(JSON.parse(options.body).q));
      return response({ hits: [
        { content_id: "wrong-content", content_title: "Sample Show", content_title_en: "Sample Show" },
        { content_id: "right-content", content_title: "Sample Show", content_title_en: "Sample Show" }
      ] });
    }
    if (u === API + "/content/wrong-content/extensive") {
      assert.equal(options.headers.Authorization, "Bearer api-token-1");
      return response({ content_id: "wrong-content", content_title: "Sample Show", mal_id: 99999 });
    }
    if (u === API + "/content/right-content/extensive") {
      assert.equal(options.headers.Authorization, "Bearer api-token-1");
      return response({ content_id: "right-content", content_title: "Sample Show", mal_id: 12345 });
    }
    if (u === API + "/content/right-content/episodes") {
      assert.equal(options.headers.Authorization, "Bearer api-token-1");
      return response({ "1": { contentTitle_episode_en: "Episode 1" }, "2": { contentTitle_episode_en: "Episode 2" } });
    }
    if (u === API + "/content/right-content/video/2") {
      assert.equal(options.headers.Authorization, "Bearer api-token-1");
      return response({
        metadata: { subtitles: { "en-US": "English", "ja-JP": "Japanese" } },
        uri: {
          stream: VIDEO,
          subtitles: {
            "ja-JP": "https://cdn.animeonsen.xyz/sample/ja.vtt",
            "en-US": "https://cdn.animeonsen.xyz/sample/en.vtt"
          }
        }
      });
    }
    if (u === VIDEO) {
      assert.equal(options.headers.Referer, BASE + "/");
      return response([
        "#EXTM3U",
        "#EXT-X-STREAM-INF:BANDWIDTH=4200000,RESOLUTION=1920x1080",
        "1080/index.m3u8",
        "#EXT-X-STREAM-INF:BANDWIDTH=1800000,RESOLUTION=1280x720",
        "720/index.m3u8"
      ].join("\n"));
    }
    throw new Error("Unexpected request: " + u);
  };
}

test("AnimeOnsen follows Kotlin OAuth/search/API flow and emits exact AniList episode HLS variants", async () => {
  const calls = [];
  const provider = loadProvider(buildSuccessfulFetch(calls));
  const candidates = await provider.getStreams("16498", "anime", 1, 2, {
    title: "Sample Show",
    titles: ["Sample Show", "Sample Alias"]
  });

  assert.equal(candidates.length, 2);
  assert.equal(Array.from(candidates, (candidate) => candidate.quality).sort().join(","), "1080p,720p");
  assert.ok(candidates.some((candidate) => candidate.url === "https://cdn.animeonsen.xyz/sample/1080/index.m3u8"));
  assert.ok(candidates.some((candidate) => candidate.url === "https://cdn.animeonsen.xyz/sample/720/index.m3u8"));
  assert.ok(candidates.every((candidate) => candidate.provider === "animeonsen"));
  assert.ok(candidates.every((candidate) => candidate.anilistId === "16498"));
  assert.ok(candidates.every((candidate) => candidate.episodeNumber === 2));
  assert.ok(candidates.every((candidate) => candidate.type === "m3u8"));
  assert.ok(candidates.every((candidate) => candidate.headers.Referer === BASE + "/"));
  assert.ok(candidates.every((candidate) => candidate.subtitles.length === 2));
  assert.equal(candidates[0].subtitles[0].lang, "English");

  const apiCalls = calls.filter((call) => call.url.startsWith(API + "/"));
  assert.ok(apiCalls.length >= 3);
  assert.ok(apiCalls.every((call) => call.options.headers.Authorization === "Bearer api-token-1"));
  assert.ok(calls.some((call) => call.url === "https://auth.animeonsen.xyz/oauth/token"));
  assert.ok(calls.some((call) => call.url === BASE + "/"));
  assert.ok(calls.some((call) => call.url === SEARCH));
  assert.equal(calls.some((call) => call.url.includes("wrong-content/video/")), false);
});

test("AnimeOnsen fails closed when the MAL mapping does not match the AniList media", async () => {
  const calls = [];
  const fetchImpl = async (url, options = {}) => {
    const u = String(url);
    calls.push({ url: u, options });
    if (u === "https://graphql.anilist.co") return response({ data: { Media: {
      id: 16498, idMal: 12345, title: { english: "Sample Show", romaji: "Sample Show" }, synonyms: []
    } } });
    if (u === BASE + "/") return response('<meta name="ao-search-token" content="search-token">');
    if (u === "https://auth.animeonsen.xyz/oauth/token") return response({ access_token: "api-token", expires_in: 300 });
    if (u === SEARCH) return response({ hits: [{ content_id: "wrong", content_title: "Sample Show" }] });
    if (u === API + "/content/wrong/extensive") return response({ content_id: "wrong", content_title: "Sample Show", mal_id: 999 });
    throw new Error("Unexpected request: " + u);
  };
  const provider = loadProvider(fetchImpl);
  const candidates = await provider.getStreams("16498", "anime", 1, 1, {});
  assert.deepEqual(Array.from(candidates), []);
  assert.equal(calls.some((call) => call.url.includes("/video/")), false);
});

test("AnimeOnsen fails closed when the exact requested episode is absent", async () => {
  const calls = [];
  const fetchImpl = async (url, options = {}) => {
    const u = String(url);
    calls.push({ url: u, options });
    if (u === "https://graphql.anilist.co") return response({ data: { Media: {
      id: 16498, idMal: 12345, title: { english: "Sample Show", romaji: "Sample Show" }, synonyms: []
    } } });
    if (u === BASE + "/") return response('<meta name="ao-search-token" content="search-token">');
    if (u === "https://auth.animeonsen.xyz/oauth/token") return response({ access_token: "api-token", expires_in: 300 });
    if (u === SEARCH) return response({ hits: [{ content_id: "right", content_title: "Sample Show" }] });
    if (u === API + "/content/right/extensive") return response({ content_id: "right", content_title: "Sample Show", mal_id: 12345 });
    if (u === API + "/content/right/episodes") return response({ "1": {}, "2": {} });
    throw new Error("Unexpected request: " + u);
  };
  const provider = loadProvider(fetchImpl);
  const candidates = await provider.getStreams("16498", "anime", 1, 9, {});
  assert.deepEqual(Array.from(candidates), []);
  assert.equal(calls.some((call) => call.url.includes("/video/")), false);
});

test("AnimeOnsen validates media type and canonical identity before making network calls", async () => {
  let networkCalls = 0;
  const provider = loadProvider(async () => {
    networkCalls++;
    throw new Error("Network must not be called for invalid input");
  });
  assert.deepEqual(Array.from(await provider.getStreams("16498", "movie", 1, 1, {})), []);
  assert.deepEqual(Array.from(await provider.getStreams("invalid", "anime", 1, 1, {})), []);
  assert.deepEqual(Array.from(await provider.getStreams("16498", "anime", 1, 0, {})), []);
  assert.equal(networkCalls, 0);
});
