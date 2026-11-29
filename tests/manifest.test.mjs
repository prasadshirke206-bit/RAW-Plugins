import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const manifest = JSON.parse(fs.readFileSync(path.join(root, "manifest.json"), "utf8"));

const existingMovieTvIds = [
  "bingr", "movy", "4khdhub", "hdhub4u", "bollyflix",
  "cinevood", "freekz", "net77", "uhdmovies", "vegamovies"
];
const implementedAnimeIds = ["allanime","anikage","anikoto","anilight","miruro","anichan","anikura","anikuro","animeheaven","anipm","animesaga","anitusk","animesalt","fouranimo","animotvslash","anineko","animestream","animostream","animesuge","anisnatch","animesogo","senshi","reanime","animeonsen","animeworldindia","animexin","animetoki","anizone","aniwaves"];
const pendingAnimeIds = ["anilab","animepahe","aniwave","av1encodes"];
const animeIds = [...implementedAnimeIds, ...pendingAnimeIds];
const enabledAnimeIds = ["allanime","anichan","anikage","anikoto","anikura","anikuro","anilight","animeheaven","animeonsen","animeworldindia","animesaga","animesalt","animesogo","animestream","animesuge","animetoki","animexin","animostream","animotvslash","anineko","anipm","anisnatch","anitusk","aniwaves","anizone","fouranimo","miruro","reanime","senshi"];

test("manifest retains the existing QuickJS movie/TV contract", () => {
  assert.equal(manifest.id, "raw-plugins");
  assert.equal(manifest.manifestVersion, 1);
  assert.equal(manifest.runtime.engine, "QuickJS");
  assert.equal(manifest.runtime.apiVersion, 1);
  assert.equal(manifest.runtime.entrypoint, "getStreams");
  assert.deepEqual(manifest.runtime.callArguments, ["tmdbId", "mediaType", "season", "episode"]);
  assert.equal(manifest.runtime.requestContext, "globalThis.__CALL_ARGS__");
});

test("anime has a separate AniList invocation contract", () => {
  assert.deepEqual(manifest.runtime.animeCallArguments, ["anilistId", "mediaType", "season", "episode"]);
  assert.equal(manifest.runtime.animeContract.identity, "AniList");
  assert.equal(manifest.runtime.animeContract.idArgument, "anilistId");
  assert.equal(manifest.runtime.animeContract.mediaType, "anime");
  assert.deepEqual(manifest.runtime.animeContract.candidateIdentityFields, ["anilistId", "episodeNumber"]);
});

test("provider IDs are unique and all referenced files exist", () => {
  const ids = manifest.providers.map((provider) => provider.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const provider of manifest.providers) {
    assert.ok(fs.existsSync(path.join(root, provider.filename)), provider.filename);
    assert.ok(provider.supportedTypes.length > 0);
    assert.ok(provider.supportedTypes.every((type) => ["movie", "tv", "anime"].includes(type)));
  }
});

test("NetMirror stays catalogue-enabled without synthesizing verification", () => {
  const provider = manifest.providers.find((item) => item.id === "net77");
  assert.ok(provider, "net77 catalogue entry");
  assert.equal(provider.enabled, true);
  assert.match(provider.description, /user-completed NetMirror verification/i);
  assert.match(provider.description, /synthetic reCAPTCHA response path is not used/i);
});

test("movie/TV provider catalogue entries remain intact", () => {
  const movieTv = manifest.providers.filter((provider) =>
    provider.supportedTypes.includes("movie") || provider.supportedTypes.includes("tv")
  );
  assert.deepEqual(movieTv.map((provider) => provider.id).sort(), existingMovieTvIds.slice().sort());
  for (const provider of movieTv) {
    assert.ok(provider.filename.startsWith("providers/movie-tv/"));
    assert.equal(provider.enabled, true, provider.id);
    assert.doesNotMatch(provider.description, /disabled pending|must not be enabled/i, provider.id);
    assert.ok(provider.supportedTypes.every((type) => type === "movie" || type === "tv"));
  }
});

test("all implemented anime providers are enabled and blocked providers stay disabled", () => {
  const anime = manifest.providers.filter((provider) => provider.supportedTypes.includes("anime"));
  assert.deepEqual(anime.map((provider) => provider.id).sort(), animeIds.slice().sort());
  for (const provider of anime) {
    assert.deepEqual(provider.supportedTypes, ["anime"]);
    // Every provider with an implemented stream-resolution entrypoint is enabled.
    // Providers requiring unsupported or verification-gated flows remain disabled.
    assert.equal(provider.enabled, enabledAnimeIds.includes(provider.id), provider.id);
    assert.ok(provider.filename.startsWith("providers/anime/"));
    assert.ok(provider.filename.endsWith(".js"));
    if (enabledAnimeIds.includes(provider.id)) assert.ok(provider.formats.length > 0, provider.id + " must declare real output formats");
  }
});

test("blocked anime providers remain disabled with explicit reasons", () => {
  const blocked = new Set(["anilab", "animepahe", "aniwave", "av1encodes"]);
  for (const id of blocked) {
    const provider = manifest.providers.find((item) => item.id === id);
    assert.ok(provider, id + " manifest entry");
    assert.equal(provider.enabled, false, id);
    assert.match(provider.description, /disabled|requires|pending|challenge|verification|official/i, id);
  }
});
test("anime QuickJS scripts parse and expose a fail-closed getStreams entrypoint", async () => {
  for (const provider of manifest.providers.filter((item) => item.supportedTypes.includes("anime"))) {
    const filename = path.join(root, provider.filename);
    const source = fs.readFileSync(filename, "utf8");
    assert.match(source, /async function getStreams\s*\(\s*anilistId\s*,\s*mediaType\s*,\s*season\s*,\s*episode/);
    assert.match(source, /globalThis\.getStreams\s*=\s*getStreams/);
    if (implementedAnimeIds.includes(provider.id)) {
      assert.match(source, /anilistId/);
      assert.match(source, /episodeNumber/);
    } else {
      // Catalogue-enabled does not mean extraction is implemented. Until its
      // provider-specific port lands, the placeholder must fail closed.
      assert.match(source, /return\s*\[\]\s*;/, provider.id);
    }
    new vm.Script(source, { filename });

    const context = {
      module: { exports: {} },
      console: { log() {}, warn() {}, error() {} },
      fetch: async () => { throw new Error("network must not be called in invalid-input test"); },
      setTimeout,
      clearTimeout,
      URL,
      URLSearchParams,
      TextEncoder,
      TextDecoder,
      Uint8Array,
      ArrayBuffer,
      atob,
      btoa
    };
    vm.runInNewContext(source, context, { filename, timeout: 2000 });
    assert.equal(typeof context.module.exports.getStreams, "function", provider.id);

    const wrongType = await context.module.exports.getStreams("16498", "movie", 1, 1, {});
    assert.deepEqual(Array.from(wrongType), []);
    const invalidId = await context.module.exports.getStreams("not-an-anilist-id", "anime", 1, 1, {});
    assert.deepEqual(Array.from(invalidId), []);
    const missingEpisode = await context.module.exports.getStreams("16498", "anime", 1, 0, {});
    assert.deepEqual(Array.from(missingEpisode), []);
  }
});


test("AnimeOnsen is present as an independent disabled AniList plugin", () => {
  const provider = manifest.providers.find((item) => item.id === "animeonsen");
  assert.ok(provider);
  assert.deepEqual(provider.supportedTypes, ["anime"]);
  assert.equal(provider.filename, "providers/anime/animeonsen.js");
  assert.equal(provider.enabled, false);
});


test("the AnimeWorld India and four-provider batch is registered but disabled", () => {
  const expected = ["animeworldindia", "animexin", "animetoki", "anizone", "aniwaves"];
  for (const id of expected) {
    const provider = manifest.providers.find((item) => item.id === id);
    assert.ok(provider, id + " manifest entry");
    assert.deepEqual(provider.supportedTypes, ["anime"]);
    assert.equal(provider.filename, "providers/anime/" + id + ".js");
    assert.equal(provider.enabled, false, id + " remains disabled until native playback acceptance");
  }
});
