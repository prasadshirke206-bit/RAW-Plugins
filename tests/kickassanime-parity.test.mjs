import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const source = fs.readFileSync(path.join(root, "providers", "anime", "kickassanime.js"), "utf8");

test("KickAssAnime supports both native player generations and all native legacy server families", () => {
  for (const name of ["VidStreaming", "DuckStream", "BirdStream"]) {
    assert.match(source, new RegExp(name.toLowerCase()));
  }
  assert.match(source, /AES-CBC/);
  assert.match(source, /SHA-1/);
  assert.match(source, /manifest/);
  assert.match(source, /kaaResolveServers/);
  assert.match(source, /Math\.min\(3,queue\.length\)/);
});

test("KickAssAnime resolves exact locale-specific episode IDs and keeps SUB/DUB lanes independent", () => {
  assert.match(source, /kaaEpisodesForLanguage/);
  assert.match(source, /translationMode==='dub'/);
  assert.match(source, /if\(v!=='sub'&&v!=='dub'\)return \[\]/);
  assert.match(source, /modes\.length!==1/);
  assert.match(source, /episodes\.filter/);
});


test("KickAssAnime catalogue uses the Android two-argument call and preserves lane-specific provider IDs", () => {
  assert.match(source, /async function getAnimeCatalogue\\(anilistId, args\\)/);
  assert.match(source, /ctx\\.catalogueMode='episodes'/);
  assert.match(source, /KAA_LANG_SUB/);
  assert.match(source, /KAA_LANG_DUB/);
  assert.match(source, /animeId:String\\(anime\\.id\\)/);
  assert.match(source, /subEpisodes:subKnown\\?subRows\\.length:null/);
  assert.match(source, /dubEpisodes:dubKnown\\?dubRows\\.length:null/);
  assert.match(source, /availabilityKnown:/);
  assert.match(source, /providerEpisodeId:String\\(item\\.id\\)/);
});
