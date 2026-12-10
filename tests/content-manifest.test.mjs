import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const manifest = JSON.parse(fs.readFileSync(path.join(root, "content-manifest.json"), "utf8"));

test("content manifest uses an independent QuickJS reading-provider contract", () => {
  assert.equal(manifest.id, "raw-content-plugins");
  assert.equal(manifest.manifestVersion, 1);
  assert.equal(manifest.runtime.engine, "QuickJS");
  assert.equal(manifest.runtime.apiVersion, 1);
  assert.equal(manifest.runtime.requestContext, "globalThis.__CALL_ARGS__");
  assert.deepEqual(manifest.providers.map(provider => provider.id).sort(), ["mangafreak", "mangak", "novelbuddy"]);
  for (const provider of manifest.providers) {
    assert.match(provider.filename, /^providers\/content\/[a-z0-9-]+\.js$/);
    assert.ok(["manga", "novel"].includes(provider.mediaType));
    assert.ok(Array.isArray(provider.methods) && provider.methods.length > 0);
    assert.equal(provider.enabled, true);
    assert.ok(fs.existsSync(path.join(root, provider.filename)), "missing provider script: " + provider.filename);
  }
});

for (const provider of manifest.providers) {
  test(provider.id + " exports every declared content entrypoint", () => {
    const filename = path.join(root, provider.filename);
    const source = fs.readFileSync(filename, "utf8");
    const module = { exports: {} };
    const context = vm.createContext({
      module,
      exports: module.exports,
      require(name) {
        if (name !== "cheerio") throw new Error("Unexpected module: " + name);
        return { load() { throw new Error("Cheerio must not run during module-load tests"); } };
      },
      URL,
      console: { log() {}, warn() {}, error() {} },
      fetch: async () => { throw new Error("Network must not run during module-load tests"); },
      cheerio: { load() { throw new Error("Cheerio must not run during module-load tests"); } }
    });
    vm.runInContext(source, context, { timeout: 5_000, filename });
    for (const method of provider.methods) {
      assert.equal(typeof module.exports[method], "function", provider.id + "." + method);
    }
  });
}
