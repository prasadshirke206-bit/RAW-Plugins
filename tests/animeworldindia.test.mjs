import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const source = fs.readFileSync(path.join(root, "providers/anime/animeworldindia.js"), "utf8");

function response(body, headers = {}) {
  return {
    ok: true,
    status: 200,
    headers: { get(name) { return headers[String(name).toLowerCase()] || ""; } },
    async text() { return typeof body === "string" ? body : JSON.stringify(body); },
    async json() { return typeof body === "string" ? JSON.parse(body) : body; }
  };
}

function detailPage(title = "Naruto", seasons) {
  return '<h2 class="text-4xl">' + title + '</h2>' +
    '<script>var season_list = ' + JSON.stringify(seasons) + ';var season_label = [];</script>';
}

function singleSeasonEpisodes() {
  return [{
    episodes: {
      all: [
        { id: 2, metadata: { number: "2", title: "The First Mission", released: "1700000000" } },
        { id: 1, metadata: { number: "1", title: "Enter Naruto", released: "1690000000" } }
      ]
    }
  }];
}

function setup(options = {}) {
  const calls = [];
  const players = options.players || [
    { type: "stream", url: "https://mystream.example/watch?id=hi-2", language: "hindi", server: "Mystream" },
    { type: "stream", url: "https://mystream.example/watch?id=en-2", language: "english", server: "Mystream" },
    { type: "embed", url: "https://mystream.example/watch?id=embed", language: "hindi", server: "Mystream" },
    { type: "stream", url: "https://others.example/watch?id=other", language: "hindi", server: "Other" }
  ];
  const searchHtml = options.searchHtml || '<div class="col-span-1">' +
    '<a href="/anime/naruto/"><img src="/cover.jpg"></a>' +
    '<div class="font-medium line-clamp-2 mb-3">Naruto</div></div>';
  const details = options.details || detailPage("Naruto", singleSeasonEpisodes());
  const episodeBody = options.episodeBody || { players };
  const watchBody = options.watchBody || '<script>sniff("player", "token-episode-2")</script>';
  const playlist = options.playlist || [
    "#EXTM3U",
    "#EXT-X-STREAM-INF:BANDWIDTH=5000000,RESOLUTION=1920x1080",
    "1080/index.m3u8",
    "#EXT-X-STREAM-INF:BANDWIDTH=2500000,RESOLUTION=1280x720",
    "720/index.m3u8"
  ].join("\n");

  const sandbox = {
    module: { exports: {} },
    console: { log() {}, warn() {}, error() {} },
    URL,
    URLSearchParams,
    fetch: async (url, init = {}) => {
      calls.push({ url: String(url), init });
      if (String(url) === "https://graphql.anilist.co") {
        return response({ data: { Media: {
          id: 20,
          title: { english: "Naruto", romaji: "Naruto", native: "ナルト", userPreferred: "Naruto" },
          synonyms: ["NARUTO"]
        } } });
      }
      if (String(url).includes("/advanced-search/page/1/")) return response(searchHtml);
      if (String(url) === "https://anime-world.co/anime/naruto/") return response(details);
      if (String(url).includes("/wp-json/kiranime/v1/episode?id=")) return response(
        typeof episodeBody === "string" ? episodeBody : JSON.stringify(episodeBody)
      );
      if (String(url).startsWith("https://mystream.example/watch")) {
        return response(watchBody, { "set-cookie": "PHPSESSID=session-123; Path=/; HttpOnly" });
      }
      if (String(url).includes("/m3u8/")) return response(playlist);
      throw new Error("Unexpected fixture request: " + url);
    }
  };
  vm.runInNewContext(source, sandbox, { filename: "animeworldindia.js", timeout: 2000 });
  return { api: sandbox.module.exports, calls };
}

test("AnimeWorldIndia resolves AniList episode through the Kotlin Mystream/HLS path", async () => {
  const { api, calls } = setup();
  const results = await api.getStreams("20", "anime", 1, 2, { lang: "hi", preferredQuality: "720p" });

  assert.equal(results.length, 2);
  assert.equal(results[0].quality, "720p", "Kotlin preferred-quality behavior is ordering, not filtering");
  assert.equal(results[1].quality, "1080p");
  assert.ok(results.every((item) => item.provider === "animeworldindia"));
  assert.ok(results.every((item) => item.anilistId === "20" && item.episodeNumber === 2));
  assert.ok(results.every((item) => item.type === "m3u8"));
  assert.ok(results.every((item) => item.language === "hindi"));
  assert.ok(results.every((item) => item.headers.Cookie === "PHPSESSID=session-123"));
  assert.ok(results.every((item) => item.headers.Accept === "*/*"));

  const episodeRequest = calls.find((call) => call.url.includes("/wp-json/kiranime/v1/episode"));
  assert.ok(episodeRequest);
  assert.ok(episodeRequest.url.endsWith("id=2"), "site episode ID comes from season_list metadata");
  const watchRequests = calls.filter((call) => call.url.startsWith("https://mystream.example/watch"));
  assert.equal(watchRequests.length, 1, "Hindi source preference maps to the Kotlin language filter");
  assert.ok(calls.some((call) => call.url.endsWith("/m3u8/token-episode-2/master.txt?s=1&cache=1")));
});

test("AnimeWorldIndia preserves Kotlin's flattened episode numbering for multiple seasons", () => {
  const seasons = [
    { episodes: { all: [
      { id: 12, metadata: { number: "2", title: "S1E2" } },
      { id: 11, metadata: { number: "1", title: "S1E1" } }
    ] } },
    { episodes: { all: [
      { id: 22, metadata: { number: "2", title: "S2E2" } },
      { id: 21, metadata: { number: "1", title: "S2E1" } }
    ] } }
  ];
  const sandbox = { module: { exports: {} }, console: { log() {} }, URL };
  vm.runInNewContext(source, sandbox);
  const selected = sandbox.module.exports.__test.exactEpisode(seasons, 3);
  assert.equal(selected.id, 21);
});

test("AnimeWorldIndia rejects a detail page whose title is not an AniList alias", async () => {
  const { api, calls } = setup({ details: detailPage("Boruto", singleSeasonEpisodes()) });
  const results = await api.getStreams("20", "anime", 1, 2, { lang: "hi" });
  assert.deepEqual(Array.from(results), []);
  assert.equal(calls.some((call) => call.url.includes("/wp-json/kiranime/v1/episode")), false);
});

test("AnimeWorldIndia fails closed when the requested exact episode is absent", async () => {
  const { api, calls } = setup();
  const results = await api.getStreams("20", "anime", 1, 99, { lang: "hi" });
  assert.deepEqual(Array.from(results), []);
  assert.equal(calls.some((call) => call.url.includes("/wp-json/kiranime/v1/episode")), false);
});

test("AnimeWorldIndia only extracts stream/Mystream entries and honors the language mapping", () => {
  const sandbox = { module: { exports: {} }, console: { log() {} }, URL };
  vm.runInNewContext(source, sandbox);
  const helper = sandbox.module.exports.__test;
  assert.equal(helper.language({ lang: "mr" }), "marathi");
  assert.equal(helper.language({ lang: "ja" }), "japanese");
  assert.equal(helper.language({}), "");
  const parsed = helper.parsePlayers('{"players":[{"type":"stream","server":"Mystream"}],"noplayer":[]}');
  assert.equal(parsed.length, 1);
});

test("AnimeWorldIndia HLS parsing emits only observed canonical heights", () => {
  const sandbox = { module: { exports: {} }, console: { log() {} }, URL };
  vm.runInNewContext(source, sandbox);
  const variants = sandbox.module.exports.__test.variants(
    "#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=900000,RESOLUTION=854x480\n480.m3u8\n#EXT-X-STREAM-INF:BANDWIDTH=100000,RESOLUTION=640x360\n360.m3u8\n#EXT-X-STREAM-INF:BANDWIDTH=10000,RESOLUTION=426x240\n240.m3u8",
    "https://mystream.example/master.m3u8"
  );
  assert.deepEqual(Array.from(variants, (item) => item.quality), ["480p", "360p", "240p"]);
});

test("AnimeWorldIndia rejects invalid invocation before making network requests", async () => {
  const { api, calls } = setup();
  assert.deepEqual(Array.from(await api.getStreams("20", "movie", 1, 2, {})), []);
  assert.deepEqual(Array.from(await api.getStreams("bad-id", "anime", 1, 2, {})), []);
  assert.deepEqual(Array.from(await api.getStreams("20", "anime", 1, 0, {})), []);
  assert.equal(calls.length, 0);
});


test("AnimeWorldIndia uses the Kotlin integer-parse fallback for malformed episode numbers", () => {
  const sandbox = { module: { exports: {} }, console: { log() {} }, URL };
  vm.runInNewContext(source, sandbox);
  const rows = [{ episodes: { all: [
    { id: 2, metadata: { number: "1.5", title: "Fallback episode two" } },
    { id: 1, metadata: { number: "1", title: "Episode one" } }
  ] } }];
  assert.equal(sandbox.module.exports.__test.exactEpisode(rows, 2).id, 2);
});
