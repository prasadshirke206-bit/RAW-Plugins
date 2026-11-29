# Anime JavaScript providers

Anime providers use the separate AniList runtime contract declared in the root `manifest.json`:

```js
getStreams(anilistId, "anime", season, episode)
```

Every stream candidate must carry the exact `anilistId` and `episodeNumber` used for the call. Provider matching uses host-validated provider mappings or a unique exact match against the title aliases supplied in `globalThis.__CALL_ARGS__`. A provider must fail closed when it cannot establish the selected title and episode without ambiguity.

| Provider ID | File | Source behavior |
|---|---|---|
| `anikoto` | `anikoto.js` | Anikoto site lookup, episode server list and mapper fallback; supported HLS/MP4 sources |
| `animecube` | `animecube.js` | AnimeCube donghua; Dailymotion/Rumble source resolution; Chinese audio |
| `hianime` | `hianime.js` | HiAnime sub/dub server selection, VidPlay/Zoko extraction and subtitle tracks |

The JS adapters normalize the providers' source objects into RAW stream candidates. They preserve observed source headers and subtitle tracks and do not invent quality values. The catalogue being enabled does not guarantee live endpoint availability or real-device playback.
