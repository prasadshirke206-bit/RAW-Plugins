import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const manifest = JSON.parse(fs.readFileSync(path.join(root, "manifest.json"), "utf8"));
const movieProviderDir = path.join(root, "providers", "movie-tv");
const animeProviderDir = path.join(root, "providers", "anime");
const expectedAnime = ["anilibria", "animefire", "animeonsen", "animenosub", "animeparadise", "hianime", "kickassanime", "shinden"];

test("manifest preserves the TMDB movie and TV runtime contract", () => {
  assert.deepEqual(manifest.runtime.callArguments, ["tmdbId", "mediaType", "season", "episode"]);
  assert.equal(manifest.runtime.entrypoint, "getStreams");
  assert.equal(manifest.runtime.requestContext, "globalThis.__CALL_ARGS__");
});

test("manifest keeps a separate AniList anime runtime contract", () => {
  assert.deepEqual(manifest.runtime.animeCallArguments, ["anilistId", "mediaType", "season", "episode"]);
  assert.deepEqual(manifest.runtime.animeContract.candidateIdentityFields, ["anilistId", "episodeNumber"]);
  assert.equal(manifest.runtime.animeContract.identity, "AniList");
  assert.equal(manifest.runtime.animeContract.mediaType, "anime");
});

test("provider ids and paths are unique and media types are valid", () => {
  const ids = new Set();
  const filenames = new Set();
  for (const provider of manifest.providers) {
    assert.ok(!ids.has(provider.id), "duplicate provider id: " + provider.id);
    assert.ok(!filenames.has(provider.filename), "duplicate provider file: " + provider.filename);
    ids.add(provider.id);
    filenames.add(provider.filename);
    assert.ok(provider.supportedTypes.length > 0);
    assert.ok(provider.supportedTypes.every(type => ["movie", "tv", "anime"].includes(type)));
    assert.match(provider.filename, /^providers\/(movie-tv|anime)\/[A-Za-z0-9._-]+\.js$/);
    if (provider.supportedTypes.includes("anime") || fs.existsSync(movieProviderDir)) {
      assert.ok(fs.existsSync(path.join(root, provider.filename)), "missing provider file: " + provider.filename);
    }
  }
});

test("Movie/TV catalogue entries remain unchanged", () => {
  const catalogue = manifest.providers
    .filter(provider => provider.supportedTypes.some(type => type === "movie" || type === "tv"))
    .map(provider => provider.filename).sort();
  assert.deepEqual(catalogue, [
    "providers/movie-tv/4khdhub.js", "providers/movie-tv/bingr.js", "providers/movie-tv/bollyflix.js",
    "providers/movie-tv/cinevood.js", "providers/movie-tv/freekz.js", "providers/movie-tv/hdhub4u.js",
    "providers/movie-tv/movy.js", "providers/movie-tv/net77.js", "providers/movie-tv/uhdmovies.js",
    "providers/movie-tv/vegamovies.js"
  ]);
  // Two existing helper scripts were already present but intentionally not in the
  // active manifest catalogue. Keep them in the repository; they are not anime files.
  for (const retained of ["7movies.js", "fmovies.js"]) {
    assert.ok(fs.existsSync(path.join(movieProviderDir, retained)), retained + " must remain untouched");
  }
});

test("anime provider catalogue includes Animadroid ports and RAW-native AnimeOnsen/Animenosub adapters", () => {
  const anime = manifest.providers.filter(provider => provider.supportedTypes.includes("anime"));
  assert.deepEqual(anime.map(provider => provider.id).sort(), expectedAnime.slice().sort());
  for (const provider of anime) {
    assert.deepEqual(provider.supportedTypes, ["anime"]);
    assert.equal(provider.enabled, true);
    assert.equal(provider.filename, "providers/anime/" + provider.id + ".js");
  }
  const onDisk = fs.readdirSync(animeProviderDir).filter(name => name.endsWith(".js")).sort();
  assert.deepEqual(onDisk, expectedAnime.map(id => id + ".js").sort());
  for (const removed of ["anikoto.js", "animecube.js"]) {
    assert.equal(fs.existsSync(path.join(animeProviderDir, removed)), false, removed + " must be removed");
  }
});

test("anime providers export getStreams and reject wrong identity before networking", async () => {
  for (const id of expectedAnime) {
    const filename = path.join(animeProviderDir, id + ".js");
    const source = fs.readFileSync(filename, "utf8");
    assert.doesNotThrow(() => new vm.Script(source, { filename }));
    let networkCalls = 0;
    const module = { exports: {} };
    const context = vm.createContext({
      module, exports: module.exports,
      require(name) {
        assert.equal(name, "cheerio");
        return { load() { throw new Error("Cheerio must not run for rejected input"); } };
      },
      console: { warn() {}, error() {}, log() {} },
      fetch: async () => { networkCalls++; throw new Error("unexpected network request"); },
      setTimeout, clearTimeout, URL, TextEncoder, TextDecoder, Uint8Array, ArrayBuffer, Promise
    });
    context.globalThis = context;
    vm.runInContext(source, context, { timeout: 5000, filename });
    const getStreams = context.module.exports.getStreams;
    assert.equal(typeof getStreams, "function", id + " must export getStreams");
    assert.deepEqual(Array.from(await getStreams("12345", "movie", 1, 1, { anilistId: "12345", episodeNumber: 1 })), []);
    assert.deepEqual(Array.from(await getStreams("not-an-id", "anime", 1, 1, { anilistId: "not-an-id", episodeNumber: 1 })), []);
    assert.deepEqual(Array.from(await getStreams("12345", "anime", 1, 0, { anilistId: "12345", episodeNumber: 0 })), []);
    assert.equal(networkCalls, 0, id + " must reject invalid identity before networking");
  }
});


test("HiAnime does not infer a contiguous DUB prefix from the catalogue count", () => {
  const source = fs.readFileSync(path.join(animeProviderDir, "hianime.js"), "utf8");
  assert.doesNotMatch(source, /episodes\\.slice\\(0,\\s*anime\\.dubEpisodes\\)/);
  assert.match(source, /var hash=preferred\\|\\|fallback/);
  assert.match(source, /hianimeRequestedMode/);
});

test("HiAnime and KickAssAnime accept exactly one playback lane per invocation", () => {
  for (const id of ["hianime", "kickassanime"]) {
    const source = fs.readFileSync(path.join(animeProviderDir, id + ".js"), "utf8");
    assert.match(source, /translationMode/);
    assert.match(source, /requestedMode|hianimeRequestedMode/);
    assert.doesNotMatch(source, /requested===['"]both['"]/);
    assert.doesNotMatch(source, /v==='both'/);
  }
});


test("Anime provider manifest declares exact RAW playback lane capabilities", () => {
  const providers = new Map(manifest.providers
    .filter(provider => provider.supportedTypes.includes("anime"))
    .map(provider => [provider.id, provider.animePlaybackModes]));
  assert.deepEqual(providers.get("hianime"), ["sub", "dub"]);
  assert.deepEqual(providers.get("kickassanime"), ["sub", "dub"]);
  assert.deepEqual(providers.get("animenosub"), ["sub", "dub"]);
  assert.deepEqual(providers.get("animeparadise"), ["sub"]);
  for (const id of ["animeonsen", "anilibria", "animefire", "shinden"]) {
    assert.deepEqual(providers.get(id), [], id + " must not be attempted for RAW Japanese SUB / English DUB");
  }
  assert.equal(manifest.runtime.animeContract.modeExecution.exactlyOneModePerCall, true);
  assert.equal(manifest.runtime.animeContract.modeExecution.combinedModeAllowed, false);
});

test("GPL-3.0 license and Animadroid attribution are included", () => {
  assert.ok(fs.existsSync(path.join(root, "LICENSE")));
  assert.ok(fs.existsSync(path.join(animeProviderDir, "LICENSE")));
  assert.equal(fs.readFileSync(path.join(root, "LICENSE"), "utf8"), fs.readFileSync(path.join(animeProviderDir, "LICENSE"), "utf8"));
  const notice = fs.readFileSync(path.join(animeProviderDir, "NOTICE.md"), "utf8");
  assert.match(notice, /borovas-dev\/animadroid/);
  assert.match(notice, /GPL-3\.0/);
});


test("HiAnime and KickAssAnime export the optional anime catalogue method", () => {
  for (const id of ["hianime", "kickassanime"]) {
    const source = fs.readFileSync(path.join(animeProviderDir, id + ".js"), "utf8");
    assert.ok(source.includes("module.exports.getAnimeCatalogue=getAnimeCatalogue"), id + " must export getAnimeCatalogue");
    assert.match(source, /async function getAnimeCatalogue/);
  }
});

test("manifest declares a backwards-compatible optional anime catalogue entrypoint", () => {
  const contract = manifest.runtime.animeContract.catalogueExecution;
  assert.equal(contract.entrypoint, "getAnimeCatalogue");
  assert.equal(contract.missingMethodMeans, "unknown");
  assert.equal(contract.failedLaneMeans, "unknown");
  assert.equal(contract.exactEpisodeIDsRequiredForEpisodeLists, true);
  assert.equal(contract.resultSchema, "schemas/anime-catalogue.schema.json");
  for (const id of ["hianime", "kickassanime"]) {
    assert.equal(manifest.providers.find(provider => provider.id === id).animeCatalogueEntrypoint, "getAnimeCatalogue");
  }
});
