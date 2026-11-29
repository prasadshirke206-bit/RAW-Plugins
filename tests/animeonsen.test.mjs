import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const filename = path.join(root, "providers/anime/animeonsen.js");
const source = fs.readFileSync(filename, "utf8");

function loadProvider(fetchImpl = async () => { throw new Error("unexpected network request"); }) {
  const sandbox = {
    module: { exports: {} },
    console: { log() {}, warn() {}, error() {} },
    fetch: fetchImpl,
    setTimeout,
    clearTimeout,
    URL,
    URLSearchParams,
    TextEncoder,
    TextDecoder,
    Uint8Array,
    ArrayBuffer,
    atob,
    btoa,
    Date,
    Math,
    JSON,
    Promise,
    Object,
    Number,
    String,
    RegExp,
    Error
  };
  vm.runInNewContext(source, sandbox, { filename, timeout: 3000 });
  return sandbox;
}

test("AnimeOnsen provider parses and exposes getStreams", () => {
  assert.doesNotThrow(() => new vm.Script(source, { filename }));
  assert.equal(typeof loadProvider().module.exports.getStreams, "function");
});

test("AnimeOnsen resolves only the exact requested episode and emits observed HLS variants/subtitles", async () => {
  const calls = [];
  const fetchImpl = async (url, options = {}) => {
    const u = String(url);
    calls.push({ url: u, options });
    if (u.endsWith("/oauth/token")) {
      return new Response(JSON.stringify({ access_token: "test-token" }), { status: 200 });
    }
    if (u.endsWith("/content/content-abc/episodes")) {
      return new Response(JSON.stringify({ "1": {}, "3": {}, "4": {} }), { status: 200 });
    }
    if (u.endsWith("/content/content-abc/video/3")) {
      return new Response(JSON.stringify({
        metadata: { subtitles: { "en-US": "English" } },
        uri: {
          stream: "https://cdn.example/master.m3u8",
          subtitles: { "en-US": "https://cdn.example/subs/en.vtt" }
        }
      }), { status: 200 });
    }
    if (u === "https://cdn.example/master.m3u8") {
      return new Response("#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=2400000,RESOLUTION=1280x720\n720/index.m3u8\n#EXT-X-STREAM-INF:BANDWIDTH=6000000,RESOLUTION=1920x1080\n1080/index.m3u8\n", { status: 200 });
    }
    throw new Error("Unexpected request: " + u);
  };
  const sandbox = loadProvider(fetchImpl);
  sandbox.__CALL_ARGS__ = {
    anilistId: "16498",
    title: "Example Anime",
    titles: ["Example Anime"],
    episodeNumber: 3,
    providerMappings: { animeonsen: { contentId: "content-abc" } }
  };
  const result = await sandbox.module.exports.getStreams("16498", "anime", 1, 3, {});
  assert.equal(result.length, 2);
  assert.deepEqual(result.map(x => x.quality), ["720p", "1080p"]);
  for (const item of result) {
    assert.equal(item.anilistId, "16498");
    assert.equal(item.episodeNumber, 3);
    assert.equal(item.provider, "animeonsen");
    assert.equal(item.subtitles[0].lang, "English");
  }
  assert.ok(calls.some(x => x.url.endsWith("/content/content-abc/video/3")));
});

test("AnimeOnsen rejects mismatched AniList and episode context before network access", async () => {
  let calls = 0;
  const sandbox = loadProvider(async () => { calls++; throw new Error("must not fetch"); });
  sandbox.__CALL_ARGS__ = { anilistId: "999", episodeNumber: 3 };
  assert.deepEqual(Array.from(await sandbox.module.exports.getStreams("16498", "anime", 1, 3, {})), []);
  sandbox.__CALL_ARGS__ = { anilistId: "16498", episodeNumber: 4 };
  assert.deepEqual(Array.from(await sandbox.module.exports.getStreams("16498", "anime", 1, 3, {})), []);
  assert.equal(calls, 0);
});
