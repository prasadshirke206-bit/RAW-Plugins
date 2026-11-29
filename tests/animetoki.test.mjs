import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const source = fs.readFileSync(path.join(root, "providers/anime/animetoki.js"), "utf8");

function response(body, status = 200, contentType = "application/json") {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get(name) { return String(name).toLowerCase() === "content-type" ? contentType : ""; } },
    async text() { return typeof body === "string" ? body : JSON.stringify(body); },
    async json() { return typeof body === "string" ? JSON.parse(body) : body; }
  };
}
function setup() {
  const calls = [];
  const search = '<li class="post-item"><a class="post-title" href="/anime/naruto">Naruto</a></li>';
  const detail = '<h1 class="post-title entry-title">Naruto</h1>' +
    '<a href="https://cloud.animetoki.com/Folder/">Cloud episodes</a>';
  const folderResponse = { node_index: 7, files: [
    { name: "Episode 1.mp4", mimeType: "video/mp4", id: "file-001" }
  ] };
  const sandbox = {
    module: { exports: {} },
    URL,
    URLSearchParams,
    TextEncoder,
    TextDecoder,
    Uint8Array,
    ArrayBuffer,
    atob,
    btoa,
    console: { log() {}, warn() {}, error() {} },
    fetch: async (url, init = {}) => {
      const key = String(url);
      calls.push({ url: key, init });
      if (key === "https://graphql.anilist.co") {
        return response({ data: { Media: {
          id: 20,
          title: { english: "Naruto", romaji: "Naruto", native: "ナルト", userPreferred: "Naruto" },
          synonyms: ["NARUTO"]
        } } });
      }
      if (key === "https://animetoki.com/?s=Naruto") return response(search, 200, "text/html");
      if (key === "https://animetoki.com/anime/naruto") return response(detail, 200, "text/html");
      if (key === "https://animetoki.com/" || key === "https://cloud.animetoki.com/" ||
          key === "https://drive.animetoki.com/") return response("", 200, "text/html");
      if (key === "https://cloud.animetoki.com/Rm9sZGVy/" && init.method === "POST") return response(folderResponse);
      throw new Error("Unexpected AnimeToki fixture URL: " + key + " " + JSON.stringify(init));
    }
  };
  vm.runInNewContext(source, sandbox, { filename: "animetoki.js", timeout: 2000 });
  return { api: sandbox.module.exports, calls };
}

test("AnimeToki maps an AniList title and cloud folder file to one exact episode", async () => {
  const { api, calls } = setup();
  const videos = await api.getStreams("20", "anime", 1, 1, {});
  assert.equal(videos.length, 1);
  assert.equal(videos[0].provider, "animetoki");
  assert.equal(videos[0].anilistId, "20");
  assert.equal(videos[0].episodeNumber, 1);
  assert.equal(videos[0].type, "mp4");
  assert.match(videos[0].url, /a=download/);
  assert.match(videos[0].url, /id=file-001/);
  assert.ok(calls.some((x) => x.url === "https://cloud.animetoki.com/Rm9sZGVy/" && x.init.method === "POST"));
});

test("AnimeToki rejects an unsupported direct media format instead of labelling it MP4", () => {
  const sandbox = { module: { exports: {} }, console: { log() {} }, URL };
  vm.runInNewContext(source, sandbox);
  assert.equal(sandbox.module.exports.__test.allowedMedia("https://cdn.example/video.avi"), false);
  assert.equal(sandbox.module.exports.__test.allowedMedia("https://cdn.example/video.webm"), false);
  assert.equal(sandbox.module.exports.__test.type("https://cdn.example/video.mkv"), "mkv");
  assert.equal(sandbox.module.exports.__test.type("https://cdn.example/video.avi"), "");
});

test("AnimeToki base64 folder segments are URL-safe and stable", () => {
  const sandbox = { module: { exports: {} }, console: { log() {} }, URL, btoa, TextEncoder };
  vm.runInNewContext(source, sandbox);
  assert.equal(sandbox.module.exports.__test.base64("Folder"), "Rm9sZGVy");
  assert.equal(sandbox.module.exports.__test.naturalCompare("Episode 2", "Episode 10") < 0, true);
});

test("AnimeToki rejects invalid AniList requests before network access", async () => {
  const { api, calls } = setup();
  assert.deepEqual(Array.from(await api.getStreams("20", "movie", 1, 1, {})), []);
  assert.deepEqual(Array.from(await api.getStreams("bad", "anime", 1, 1, {})), []);
  assert.equal(calls.length, 0);
});
