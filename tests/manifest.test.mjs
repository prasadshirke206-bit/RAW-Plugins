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

test("manifest preserves the TMDB movie and TV runtime contract", () => {
  assert.deepEqual(manifest.runtime.callArguments, [
    "tmdbId",
    "mediaType",
    "season",
    "episode"
  ]);
  assert.equal(manifest.runtime.entrypoint, "getStreams");
  assert.equal(manifest.runtime.requestContext, "globalThis.__CALL_ARGS__");
});

test("manifest exposes a separate AniList anime runtime contract", () => {
  assert.deepEqual(manifest.runtime.animeCallArguments, [
    "anilistId",
    "mediaType",
    "season",
    "episode"
  ]);
  assert.deepEqual(manifest.runtime.animeContract.candidateIdentityFields, [
    "anilistId",
    "episodeNumber"
  ]);
  assert.equal(manifest.runtime.animeContract.identity, "AniList");
  assert.equal(manifest.runtime.animeContract.mediaType, "anime");
});

test("every manifest provider has a unique id, path and supported media type", () => {
  const ids = new Set();
  const filenames = new Set();

  for (const provider of manifest.providers) {
    assert.ok(!ids.has(provider.id), `duplicate provider id: ${provider.id}`);
    assert.ok(!filenames.has(provider.filename), `duplicate provider file: ${provider.filename}`);
    ids.add(provider.id);
    filenames.add(provider.filename);

    assert.ok(provider.supportedTypes.length > 0);
    assert.ok(provider.supportedTypes.every(type => ["movie", "tv", "anime"].includes(type)));
    assert.match(provider.filename, /^providers\/(movie-tv|anime)\/[A-Za-z0-9._-]+\.js$/);
    assert.ok(fs.existsSync(path.join(root, provider.filename)), `missing provider file: ${provider.filename}`);
  }
});

test("all movie and TV scripts remain catalogued", () => {
  const diskFiles = fs.readdirSync(movieProviderDir)
    .filter(name => name.endsWith(".js") && name !== "provider-template.js")
    .map(name => `providers/movie-tv/${name}`)
    .sort();
  const catalogueFiles = manifest.providers
    .filter(provider => provider.supportedTypes.some(type => type === "movie" || type === "tv"))
    .map(provider => provider.filename)
    .sort();

  assert.deepEqual(catalogueFiles, diskFiles);
});

test("the three added anime providers are connected and expose getStreams", async () => {
  const expected = [
    ["anikoto", "providers/anime/anikoto.js"],
    ["animecube", "providers/anime/animecube.js"],
    ["hianime", "providers/anime/hianime.js"]
  ];
  const catalogue = new Map(manifest.providers.map(provider => [provider.id, provider]));

  for (const [id, filename] of expected) {
    const provider = catalogue.get(id);
    assert.ok(provider, `missing manifest provider: ${id}`);
    assert.deepEqual(provider.supportedTypes, ["anime"]);
    assert.equal(provider.filename, filename);
    assert.equal(provider.enabled, true);

    const source = fs.readFileSync(path.join(root, filename), "utf8");
    assert.doesNotThrow(() => new Function(source), `syntax error in ${filename}`);

    const sandbox = { console, __CALL_ARGS__: {} };
    vm.runInNewContext(source, sandbox, { timeout: 3000 });
    assert.equal(typeof sandbox.getStreams, "function", `${id} did not expose getStreams`);
    assert.deepEqual(
      Array.from(await sandbox.getStreams("123", "movie", 1, 1)),
      [],
      `${id} should reject the movie runtime contract`
    );
  }

  const onDisk = fs.readdirSync(animeProviderDir).filter(name => name.endsWith(".js")).sort();
  assert.deepEqual(onDisk, ["anikoto.js", "animecube.js", "hianime.js"].sort());
});
