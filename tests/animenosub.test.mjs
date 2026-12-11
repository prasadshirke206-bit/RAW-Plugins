import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const filename = path.join(root, "providers", "anime", "animenosub.js");
const source = fs.readFileSync(filename, "utf8");

test("Animenosub exports an AniList-bound QuickJS stream entrypoint", () => {
  assert.doesNotThrow(() => new vm.Script(source, { filename }));
  const module = { exports: {} };
  let requests = 0;
  const context = vm.createContext({
    module,
    exports: module.exports,
    require(name) {
      assert.equal(name, "cheerio");
      return { load() { throw new Error("Cheerio should not be used for invalid requests"); } };
    },
    URL,
    TextEncoder,
    TextDecoder,
    Uint8Array,
    ArrayBuffer,
    Promise,
    console: { log() {}, warn() {}, error() {} },
    fetch: async () => { requests++; throw new Error("unexpected request"); }
  });
  context.globalThis = context;
  vm.runInContext(source, context, { timeout: 5_000, filename });
  assert.equal(typeof module.exports.getStreams, "function");
  return module.exports.getStreams("12345", "movie", 1, 1, {
    anilistId: "12345",
    episodeNumber: 1
  }).then(result => {
    assert.deepEqual(Array.from(result), []);
    assert.equal(requests, 0);
  });
});

test("Animenosub uses the exact episode row and explicit server SUB/DUB labels only", () => {
  assert.match(source, /episodeRows\.filter\(function\(item\)\{return item\.number===episode;\}\)/);
  assert.match(source, /animePlaybackMode:lane/);
  assert.match(source, /soft\[-_ \]\?sub\|subbed\|sub\|dubbed\|dub/);
  assert.match(source, /Math\.min\(3,servers\.length\)/);
  assert.match(source, /player_ajax/);
  for (const extractor of ["extractNova", "extractMoon", "extractVidmoly", "extractStreamWish", "extractVtube", "extractWolfstream"]) {
    assert.match(source, new RegExp(extractor));
  }
});


function loadAnimenosubHelpers() {
  const module = { exports: {} };
  const context = vm.createContext({
    module,
    exports: module.exports,
    require(name) {
      assert.equal(name, "cheerio");
      return { load() { throw new Error("HTML parser not needed for manifest-language tests"); } };
    },
    URL, TextEncoder, TextDecoder, Uint8Array, ArrayBuffer, Promise,
    console: { log() {}, warn() {}, error() {} },
    fetch: async () => { throw new Error("No network in manifest-language tests"); }
  });
  context.globalThis = context;
  vm.runInContext(source, context, { timeout: 5_000, filename });
  return module.exports.__test;
}

test("Animenosub extracts English/Japanese only from explicit HLS audio groups", () => {
  const helpers = loadAnimenosubHelpers();
  const master = [
    "#EXTM3U",
    '#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="audio",NAME="Japanese",LANGUAGE="jpn",URI="audio/ja/index.m3u8"',
    '#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="audio",NAME="English",LANGUAGE="eng",URI="audio/en/index.m3u8"',
    '#EXT-X-STREAM-INF:BANDWIDTH=1000000,RESOLUTION=1280x720',
    "video/720/index.m3u8"
  ].join("\\n");
  assert.deepEqual(Array.from(helpers.parseHlsAudioLanguageInventory(master)), ["ja", "en"]);
  const japaneseOnly = master.split("\\n").filter(line => !line.includes('NAME="English"')).join("\\n");
  assert.deepEqual(Array.from(helpers.parseHlsAudioLanguageInventory(japaneseOnly)), ["ja"]);
  const unlabeled = "#EXTM3U\\n#EXT-X-STREAM-INF:BANDWIDTH=1000\\nvideo.m3u8";
  assert.deepEqual(Array.from(helpers.parseHlsAudioLanguageInventory(unlabeled)), []);
});

test("Animenosub DASH audio inventory uses audio AdaptationSet language only", () => {
  const helpers = loadAnimenosubHelpers();
  const mpd = '<MPD><Period>' +
    '<AdaptationSet mimeType="video/mp4"><Representation id="v1"/></AdaptationSet>' +
    '<AdaptationSet contentType="audio" lang="en"><Representation id="a1"/></AdaptationSet>' +
    '<AdaptationSet mimeType="audio/mp4" lang="ja"><Representation id="a2"/></AdaptationSet>' +
    '</Period></MPD>';
  assert.deepEqual(Array.from(helpers.parseMpdAudioLanguageInventory(mpd)), ["en", "ja"]);
});
