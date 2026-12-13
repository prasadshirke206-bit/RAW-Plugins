import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const source = fs.readFileSync(path.join(root, "providers", "anime", "kickassanime.js"), "utf8");

function loadProvider(fetchImpl, callArgs) {
  const module = { exports: {} };
  const context = vm.createContext({
    module,
    exports: module.exports,
    URL,
    TextEncoder,
    TextDecoder,
    Uint8Array,
    ArrayBuffer,
    atob,
    fetch: fetchImpl,
    console: { warn() {}, log() {}, error() {} },
    require(name) {
      assert.equal(name, "cheerio");
      return { load() { throw new Error("Cheerio not used by the cat-player API path"); } };
    }
  });
  context.globalThis = context;
  context.__CALL_ARGS__ = callArgs;
  vm.runInContext(source, context, { timeout: 5_000, filename: "kickassanime.js" });
  return context.module.exports;
}

test("KAA matches BCP-47 English/Japanese audio rendition tags", () => {
  const provider = loadProvider(async () => { throw new Error("not used"); }, {});
  const master = [
    "#EXTM3U",
    '#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="a",NAME="English",LANGUAGE="en-US",DEFAULT=YES,URI="audio/en.m3u8"',
    '#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="a",NAME="Japanese",LANGUAGE="ja-JP",DEFAULT=NO,URI="audio/ja.m3u8"'
  ].join("\n");
  assert.equal(
    provider.__test.kaaAudioRendition(master, "https://cdn.example/master.m3u8", ["eng", "en"]),
    "https://cdn.example/audio/en.m3u8"
  );
  assert.equal(
    provider.__test.kaaAudioRendition(master, "https://cdn.example/master.m3u8", ["jpn", "ja"]),
    "https://cdn.example/audio/ja.m3u8"
  );
});

test("KAA uses catalogue-bound show and episode IDs without re-fetching the full episode list", async () => {
  const requests = [];
  const callArgs = {
    anilistId: "195516",
    mediaType: "anime",
    episodeNumber: 4,
    seasonEpisode: 4,
    translationMode: "sub",
    audioPreference: "sub",
    provider: "kickassanime",
    providerId: "kickassanime",
    providerMediaId: "the-apothecary-diaries",
    providerEpisodeId: "ep-4-apothecary-episode-four",
    title: "The Apothecary Diaries",
    name: "The Apothecary Diaries",
    originalTitle: "The Apothecary Diaries",
    englishTitle: "The Apothecary Diaries",
    titles: ["The Apothecary Diaries"]
  };
  const provider = loadProvider(async url => {
    const value = String(url);
    requests.push(value);
    let body;
    if (value.includes("/api/show/the-apothecary-diaries/episode/ep-4-apothecary-episode-four")) {
      body = JSON.stringify({
        language: "ja-JP",
        servers: [{
          name: "cat-player",
          src: "https://player.example/cat-player/player?id=episode-four"
        }]
      });
    } else if (value === "https://player.example/cat-player/player?id=episode-four") {
      body = '{"manifest":[0,"https:\\/\\/cdn.example/master.m3u8"],"language":[0,"en"],"name":[0,"English"],"src":[0,"https:\\/\\/cdn.example/subtitles/en.vtt"]}';
    } else if (value === "https://cdn.example/master.m3u8") {
      body = [
        "#EXTM3U",
        '#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="a",NAME="Japanese",LANGUAGE="ja-JP",DEFAULT=YES,URI="audio/ja.m3u8"',
        '#EXT-X-STREAM-INF:BANDWIDTH=2400000,RESOLUTION=1280x720,CODECS="avc1.4d401f"',
        "video/720.m3u8",
        '#EXT-X-STREAM-INF:BANDWIDTH=1200000,RESOLUTION=854x480,CODECS="avc1.4d401e"',
        "video/480.m3u8"
      ].join("\n");
    } else {
      throw new Error("Unexpected URL: " + value);
    }
    return { ok: true, status: 200, body, text: async () => body };
  }, callArgs);

  const candidates = await provider.getStreams("195516", "anime", 1, 4, callArgs);
  assert.equal(candidates.length, 2);
  assert.ok(candidates.every(candidate => candidate.url.startsWith("https://cdn.example/video/")));
  assert.equal(candidates[0].quality, "720p");
  assert.equal(candidates[1].quality, "480p");
  assert.equal(candidates[0].externalAudio[0].url, "https://cdn.example/audio/ja.m3u8");
  assert.equal(candidates[0].externalAudio[0].language, "ja");
  assert.ok(requests.some(url => url.includes("/episode/ep-4-apothecary-episode-four")));
  assert.ok(!requests.some(url => url.includes("/episodes?page=")), "must not fetch the full episode list again");
  assert.ok(!requests.some(url => url.includes("/api/fsearch")), "must not title-search when a catalogue show ID exists");
});
