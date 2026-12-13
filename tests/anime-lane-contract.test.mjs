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


test("KickAssAnime exposes the Android-compatible independent episode catalogue", () => {
  const source = fs.readFileSync(path.join(root, "providers", "anime", "kickassanime.js"), "utf8");
  assert.match(source, /async function getAnimeCatalogue\\(anilistId, args\\)/);
  assert.match(source, /module\\.exports\\.getAnimeCatalogue=getAnimeCatalogue/);
  assert.match(source, /ctx\\.catalogueMode='episodes'/);
  assert.match(source, /kaaEpisodesForLanguage\\(anime,KAA_LANG_SUB/);
  assert.match(source, /kaaEpisodesForLanguage\\(anime,KAA_LANG_DUB/);
  assert.match(source, /providerEpisodeId:String\\(item\\.id\\)/);
  assert.match(source, /availabilityKnown:\\{sub:subKnown,dub:dubKnown\\}/);
  assert.match(source, /episodesByMode:/);
  assert.equal(manifest.version, "1.14.3");
  assert.equal(manifest.runtime.animeContract.catalogueExecution.entrypoint, "getAnimeCatalogue");
  assert.equal(manifest.runtime.animeContract.catalogueExecution.requestContext, "globalThis.__CALL_ARGS__");
  assert.equal(manifest.providers.find(item => item.id === "kickassanime").animeCatalogueEntrypoint, "getAnimeCatalogue");
  assert.equal(manifest.providers.find(item => item.id === "hianime").animeCatalogueEntrypoint, undefined);
});
