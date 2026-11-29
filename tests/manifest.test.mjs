import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const manifest = JSON.parse(fs.readFileSync(path.join(root, "manifest.json"), "utf8"));
const movieProviderDir = path.join(root, "providers", "movie-tv");

test("manifest retains the TMDB movie and TV runtime contract", () => {
  assert.deepEqual(manifest.runtime.callArguments, [
    "tmdbId",
    "mediaType",
    "season",
    "episode"
  ]);
  assert.equal(manifest.runtime.entrypoint, "getStreams");
  assert.equal(manifest.runtime.requestContext, "globalThis.__CALL_ARGS__");
  assert.equal(Object.hasOwn(manifest.runtime, "animeCallArguments"), false);
  assert.equal(Object.hasOwn(manifest.runtime, "animeContract"), false);
});

test("catalogue contains only movie and TV providers with existing files", () => {
  assert.ok(manifest.providers.length > 0);

  const ids = new Set();
  const filenames = new Set();

  for (const provider of manifest.providers) {
    assert.ok(!ids.has(provider.id), `duplicate provider id: ${provider.id}`);
    assert.ok(!filenames.has(provider.filename), `duplicate provider file: ${provider.filename}`);
    ids.add(provider.id);
    filenames.add(provider.filename);

    assert.ok(provider.supportedTypes.length > 0);
    assert.ok(provider.supportedTypes.every(type => type === "movie" || type === "tv"));
    assert.match(provider.filename, /^providers\/movie-tv\/[A-Za-z0-9._-]+\.js$/);
    assert.ok(fs.existsSync(path.join(root, provider.filename)), `missing provider file: ${provider.filename}`);
  }
});

test("every non-template movie and TV JavaScript provider is catalogued", () => {
  const diskFiles = fs.readdirSync(movieProviderDir)
    .filter(name => name.endsWith(".js") && name !== "provider-template.js")
    .map(name => `providers/movie-tv/${name}`)
    .sort();

  const catalogueFiles = manifest.providers.map(provider => provider.filename).sort();
  assert.deepEqual(catalogueFiles, diskFiles);
});

test("anime provider source trees are absent from the cleaned repository", () => {
  for (const relativePath of ["anime", "providers/anime", "src/eu/kanade/tachiyomi/animeextension"]) {
    assert.equal(fs.existsSync(path.join(root, relativePath)), false, `unexpected anime source tree: ${relativePath}`);
  }
});
