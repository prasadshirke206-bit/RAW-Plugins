import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const manifest = JSON.parse(fs.readFileSync(path.join(root, "manifest.json"), "utf8"));

function loadHelpers(relativePath) {
  const filename = path.join(root, relativePath);
  const source = fs.readFileSync(filename, "utf8");
  const module = { exports: {} };
  const context = vm.createContext({
    module,
    exports: module.exports,
    require(name) {
      assert.equal(name, "cheerio");
      return { load() { throw new Error("Cheerio not used by pure lane helper tests"); } };
    },
    URL,
    TextEncoder,
    TextDecoder,
    Uint8Array,
    ArrayBuffer,
    console: { log() {}, warn() {}, error() {} },
    fetch: async () => { throw new Error("Network not used by pure lane helper tests"); }
  });
  context.globalThis = context;
  vm.runInContext(source, context, { timeout: 5_000, filename });
  return { helpers: module.exports.__test, source };
}

test("manifest declares one QuickJS Anime lane per invocation", () => {
  assert.equal(manifest.version, "1.14.3");
  assert.deepEqual(manifest.runtime.animeContract.modeExecution.modes, ["sub", "dub"]);
  assert.equal(manifest.runtime.animeContract.modeExecution.exactlyOneModePerCall, true);
  assert.equal(manifest.runtime.animeContract.modeExecution.combinedModeAllowed, false);
});

test("HiAnime accepts SUB or DUB but rejects combined mode", () => {
  const { helpers } = loadHelpers("providers/anime/hianime.js");
  assert.equal(helpers.hianimeRequestedMode({ translationMode: "sub" }), "sub");
  assert.equal(helpers.hianimeRequestedMode({ translationMode: "dub" }), "dub");
  assert.equal(helpers.hianimeRequestedMode({ translationMode: "both" }), null);
  assert.equal(helpers.hianimeRequestedMode({ translationMode: "sub+dub" }), null);
});

test("KickAssAnime fetches exactly one locale list per invocation", () => {
  const { helpers, source } = loadHelpers("providers/anime/kickassanime.js");
  assert.deepEqual(Array.from(helpers.kaaRequestedModes({ translationMode: "sub" })), ["sub"]);
  assert.deepEqual(Array.from(helpers.kaaRequestedModes({ translationMode: "dub" })), ["dub"]);
  assert.deepEqual(Array.from(helpers.kaaRequestedModes({ translationMode: "both" })), []);
  assert.match(source, /if\(modes\.length!==1\)return \[\]/);
  assert.match(source, /return e\.translationMode===requestedMode&&rawSameEpisode/);
});

test("Animenosub filters all returned candidates to the requested episode lane", () => {
  const { source } = loadHelpers("providers/anime/animenosub.js");
  assert.match(source, /requestedMode!=='sub'&&requestedMode!=='dub'/);
  assert.match(source, /candidate\.animePlaybackMode===requestedMode/);
  assert.match(source, /verifyCandidateAudioInventory\(candidate,requestedMode\)/);
});

test("AnimeParadise explicitly remains SUB-only", () => {
  const { source } = loadHelpers("providers/anime/animeparadise.js");
  assert.match(source, /if\(!epNumber\|\|rawIsDub\(ctx\)\) return \[\]/);
});


test("HiAnime catalogue uses exact SUB/DUB search badge counts and does not infer episode prefix rows", () => {
  const { helpers } = loadHelpers("providers/anime/hianime.js");
  const result = helpers.hianimeCatalogue({
    id: "one-piece-100", title: "One Piece", coverUrl: "https://img.example/poster.jpg",
    subEpisodes: 1180, dubEpisodes: 1163
  }, 21, "counts");
  assert.equal(JSON.stringify(result), JSON.stringify({
    providerId: "hianime",
    anilistId: 21,
    animeId: "one-piece-100",
    title: "One Piece",
    posterUrl: "https://img.example/poster.jpg",
    subEpisodes: 1180,
    dubEpisodes: 1163,
    episodesByMode: { sub: [], dub: [] },
    availabilityKnown: { sub: true, dub: true },
    catalogueMode: "counts"
  }));
  const unavailable = helpers.hianimeCatalogue({ id: "x", title: "X" }, 21, "counts");
  assert.equal(unavailable, null);
});

test("KickAssAnime catalogue maps exact lane episode IDs without assuming a DUB prefix", () => {
  const { helpers } = loadHelpers("providers/anime/kickassanime.js");
  const rows = [
    { number: "1", id: "ep-1-a", title: "One" },
    { number: "3", id: "ep-3-c", title: "Three" },
    { number: "8", id: "ep-8-h", title: "Eight" }
  ];
  const mapped = helpers.kaaCatalogueRows({ id: "one-piece", title: "One Piece" }, 21, rows, rows);
  assert.equal(mapped.anilistId, 21);
  assert.equal(mapped.subEpisodes, 3);
  assert.equal(mapped.dubEpisodes, 3);
  assert.equal(JSON.stringify(mapped.episodesByMode.sub.map(e => e.number)), JSON.stringify(["1", "3", "8"]));
  assert.equal(JSON.stringify(mapped.episodesByMode.dub.map(e => e.number)), JSON.stringify(["1", "3", "8"]));
  assert.equal(JSON.stringify(mapped.episodesByMode.dub.map(e => e.providerEpisodeId)), JSON.stringify(["ep-1-a", "ep-3-c", "ep-8-h"]));
  const partial = helpers.kaaCatalogueRows({ id: "one-piece", title: "One Piece" }, 21, null, rows);
  assert.equal(partial.subEpisodes, null);
  assert.equal(partial.availabilityKnown.sub, false);
  assert.equal(partial.availabilityKnown.dub, true);
});
