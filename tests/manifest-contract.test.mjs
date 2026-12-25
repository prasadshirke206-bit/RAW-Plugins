import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const manifestPath = path.join(root, "manifest.json");
const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));

test("repository manifest uses the supported RAW QuickJS contract", () => {
  assert.equal(manifest.id, "raw-plugins");
  assert.match(manifest.version, /^\d+\.\d+\.\d+$/);
  assert.equal(manifest.manifestVersion, 1);
  assert.equal(manifest.runtime?.engine, "QuickJS");
  assert.equal(manifest.runtime?.apiVersion, 1);
  assert.equal(manifest.runtime?.entrypoint, "getStreams");
  assert.deepEqual(manifest.runtime?.callArguments, [
    "tmdbId",
    "mediaType",
    "season",
    "episode",
  ]);
  assert.equal(manifest.runtime?.requestContext, "globalThis.__CALL_ARGS__");
});

test("provider IDs are unique and every declared script exists within the repository", () => {
  assert.ok(Array.isArray(manifest.providers));
  const ids = new Set();

  for (const provider of manifest.providers) {
    assert.match(provider.id, /^[a-z0-9][a-z0-9-]*$/);
    assert.ok(!ids.has(provider.id), `duplicate provider id: ${provider.id}`);
    ids.add(provider.id);

    assert.match(provider.version, /^\d+\.\d+\.\d+$/);
    assert.ok(provider.name?.trim(), `missing provider name: ${provider.id}`);
    assert.ok(provider.enabled === true || provider.enabled === false);
    assert.ok(
      Array.isArray(provider.supportedTypes) &&
        provider.supportedTypes.length > 0 &&
        provider.supportedTypes.every((type) => ["movie", "tv", "anime"].includes(type)),
      `invalid supportedTypes for ${provider.id}`,
    );
    assert.ok(
      typeof provider.filename === "string" &&
        /^providers\/(movie-tv|anime)\/[A-Za-z0-9._-]+\.js$/.test(provider.filename),
      `invalid provider filename: ${provider.id}`,
    );

    const scriptPath = path.resolve(root, provider.filename);
    assert.ok(
      scriptPath.startsWith(path.join(root, "providers") + path.sep),
      `provider path escapes repository: ${provider.id}`,
    );
    assert.ok(fs.existsSync(scriptPath), `missing provider script: ${provider.filename}`);
    assert.ok(fs.statSync(scriptPath).size <= 4 * 1024 * 1024, `provider script exceeds RAW limit: ${provider.id}`);
  }
});

test("all declared provider scripts parse as JavaScript and expose getStreams", () => {
  for (const provider of manifest.providers) {
    const scriptPath = path.join(root, provider.filename);
    const source = fs.readFileSync(scriptPath, "utf8");

    assert.ok(source.includes("getStreams"), `missing getStreams entrypoint: ${provider.id}`);
    assert.doesNotThrow(
      () => new vm.Script(source, { filename: provider.filename }),
      `JavaScript syntax error in ${provider.id}`,
    );
  }
});

test("new Movie/TV providers are present and enabled", () => {
  const providers = new Map(manifest.providers.map((provider) => [provider.id, provider]));
  for (const id of ["1tamilmv", "7movies", "fmovies", "racz", "netout"]) {
    const provider = providers.get(id);
    assert.ok(provider, `provider is not registered: ${id}`);
    assert.equal(provider.enabled, true, `provider is not enabled: ${id}`);
    assert.ok(
      provider.supportedTypes.includes("movie") && provider.supportedTypes.includes("tv"),
      `provider must support both movie and tv: ${id}`,
    );
  }
});
