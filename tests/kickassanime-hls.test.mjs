import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const source = fs.readFileSync(path.join(root, "providers", "anime", "kickassanime.js"), "utf8");

function loadProvider() {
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
    console: { warn() {}, log() {}, error() {} },
    require(name) {
      assert.equal(name, "cheerio");
      return { load() { throw new Error("Cheerio is not used by these parser helpers"); } };
    }
  });
  context.globalThis = context;
  vm.runInContext(source, context, { timeout: 5_000, filename: "kickassanime.js" });
  return context.module.exports;
}

test("KickAssAnime subtitle parser tolerates non-zero serialized indexes and extra fields", () => {
  const provider = loadProvider();
  const page = [
    '"language":[1,"en"],"id":[1,"sub-1"],"name":[1,"English"],"kind":[1,"captions"],"src":[1,"https:\\/\\/cdn.example/subs/en.vtt"]',
    '"language":[0,"ja"],"metadata":[0,"extra"],"name":[0,"Japanese"],"src":[0,"https:\\/\\/cdn.example/subs/ja.vtt"]'
  ].join("}");
  const tracks = provider.__test.kaaSubtitleTracksFromPage(page, "https://player.example/watch");
  assert.equal(tracks.length, 2);
  assert.equal(tracks[0].lang, "en");
  assert.equal(tracks[0].url, "https://cdn.example/subs/en.vtt");
  assert.equal(tracks[0].format, "vtt");
  assert.equal(tracks[1].lang, "ja");
  assert.equal(tracks[1].url, "https://cdn.example/subs/ja.vtt");
});

test("KickAssAnime master parser returns direct variant URLs for the host player", () => {
  const provider = loadProvider();
  const master = [
    "#EXTM3U",
    '#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="audio",NAME="English",LANGUAGE="eng",DEFAULT=YES,URI="audio/en.m3u8"',
    '#EXT-X-STREAM-INF:BANDWIDTH=4500000,RESOLUTION=1920x1080,CODECS="avc1.640028,mp4a.40.2",AUDIO="audio"',
    "video/1080.m3u8",
    '#EXT-X-STREAM-INF:BANDWIDTH=2200000,RESOLUTION=1280x720,CODECS="avc1.4d401f,mp4a.40.2",AUDIO="audio"',
    "video/720.m3u8"
  ].join("\n");
  const parsed = provider.__test.kaaParseHlsMaster(master, "https://cdn.example/master.m3u8");
  assert.deepEqual(
    Array.from(parsed.variants, item => [item.quality, item.url]),
    [
      [1080, "https://cdn.example/video/1080.m3u8"],
      [720, "https://cdn.example/video/720.m3u8"]
    ]
  );
  assert.equal(parsed.audio, "https://cdn.example/audio/en.m3u8");
});


test("KickAssAnime matches BCP-47 language tags for separate audio renditions", () => {
  const provider = loadProvider();
  const master = [
    "#EXTM3U",
    '#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="a",NAME="English",LANGUAGE="en-US",DEFAULT=YES,URI="audio/en.m3u8"',
    '#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="a",NAME="Japanese",LANGUAGE="ja-JP",DEFAULT=NO,URI="audio/ja.m3u8"'
  ].join("\\n");
  assert.equal(
    provider.__test.kaaAudioRendition(master, "https://cdn.example/master.m3u8", ["eng", "en"]),
    "https://cdn.example/audio/en.m3u8"
  );
  assert.equal(
    provider.__test.kaaAudioRendition(master, "https://cdn.example/master.m3u8", ["jpn", "ja"]),
    "https://cdn.example/audio/ja.m3u8"
  );
});
