import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function loadTestHelpers(filename) {
  const source = fs.readFileSync(path.join(root, filename), "utf8");
  const module = { exports: {} };
  const context = vm.createContext({
    module,
    exports: module.exports,
    require(name) {
      assert.equal(name, "cheerio");
      return { load() { throw new Error("HTML parsing is not part of these HLS parser tests"); } };
    },
    URL,
    TextEncoder,
    TextDecoder,
    Uint8Array,
    ArrayBuffer,
    console: { log() {}, warn() {}, error() {} },
    fetch: async () => { throw new Error("Network is not part of these parser tests"); }
  });
  context.globalThis = context;
  vm.runInContext(source, context, { timeout: 5_000, filename });
  assert.equal(typeof module.exports.__test, "object");
  return module.exports.__test;
}

test("KickAssAnime only returns the requested real master audio rendition", () => {
  const { kaaAudioRendition } = loadTestHelpers("providers/anime/kickassanime.js");
  const master = [
    "#EXTM3U",
    '#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="audio",NAME="Japanese",LANGUAGE="jpn",URI="audio/ja/index.m3u8"',
    '#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="audio",NAME="English",LANGUAGE="eng",URI="audio/en/index.m3u8"',
    "#EXT-X-STREAM-INF:BANDWIDTH=1000000,RESOLUTION=1280x720",
    "video/720/index.m3u8"
  ].join("\n");
  assert.equal(kaaAudioRendition(master, "https://media.example/master.m3u8", ["eng", "en"]),
    "https://media.example/audio/en/index.m3u8");
  assert.equal(kaaAudioRendition(master, "https://media.example/master.m3u8", ["jpn", "ja"]),
    "https://media.example/audio/ja/index.m3u8");
  const japaneseOnly = master.split("\n").filter(line => !line.includes('NAME="English"')).join("\n");
  assert.equal(kaaAudioRendition(japaneseOnly, "https://media.example/master.m3u8", ["eng", "en"]), null);
});

test("HiAnime returns English DUB inventory only from explicit English master tags", () => {
  const { hianimeParseAudioRenditions } = loadTestHelpers("providers/anime/hianime.js");
  const master = [
    "#EXTM3U",
    '#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="audio",NAME="Japanese",LANGUAGE="ja",URI="audio/ja/index.m3u8"',
    '#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="audio",NAME="English",LANGUAGE="en",URI="audio/en/index.m3u8"',
    "#EXT-X-STREAM-INF:BANDWIDTH=1000000,RESOLUTION=1280x720",
    "video/720/index.m3u8"
  ].join("\n");
  const parsed = hianimeParseAudioRenditions(master, "https://media.example/master.m3u8");
  assert.deepEqual(Array.from(parsed.languages), ["ja", "en"]);
  assert.equal(parsed.tracks.find(track => track.language === "en").url,
    "https://media.example/audio/en/index.m3u8");

  const japaneseOnly = hianimeParseAudioRenditions(master.replace(
    '#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="audio",NAME="English",LANGUAGE="en",URI="audio/en/index.m3u8"\n',
    ""
  ), "https://media.example/master.m3u8");
  assert.deepEqual(Array.from(japaneseOnly.languages), ["ja"]);
  assert.equal(japaneseOnly.tracks.some(track => track.language === "en"), false);
});

test("HiAnime can identify an explicit in-band language but never invents an external audio URL", () => {
  const { hianimeParseAudioRenditions } = loadTestHelpers("providers/anime/hianime.js");
  const master = [
    "#EXTM3U",
    '#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="audio",NAME="English",LANGUAGE="en"',
    "#EXT-X-STREAM-INF:BANDWIDTH=1000000,RESOLUTION=1280x720",
    "video/720/index.m3u8"
  ].join("\n");
  const parsed = hianimeParseAudioRenditions(master, "https://media.example/master.m3u8");
  assert.deepEqual(Array.from(parsed.languages), ["en"]);
  assert.equal(parsed.tracks.length, 0);
});


test("KickAssAnime sends its exact requested audio playlist to MPV with provider headers", () => {
  const source = fs.readFileSync(path.join(root, "providers", "anime", "kickassanime.js"), "utf8");
  assert.match(source, /externalAudio\.push\(\{[\s\S]*?url:requestedAudio[\s\S]*?language:requestedLanguage[\s\S]*?headers:headers/);
  assert.match(source, /externalAudio:externalAudio/);
});

test("HiAnime sends only the requested HLS audio renditions to MPV with embed headers", () => {
  const source = fs.readFileSync(path.join(root, "providers", "anime", "hianime.js"), "utf8");
  assert.match(source, /var selectedAudio=audio\.tracks\.filter/);
  assert.match(source, /externalAudio:selectedAudio/);
  assert.match(source, /headers:streamHeaders/);
});
