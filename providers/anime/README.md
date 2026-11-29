# RAW QuickJS Anime Providers

Each script is an independent QuickJS provider referenced by the root `manifest.json`.

## Contract

```js
getStreams(anilistId, "anime", season, episode)
```

The full host-supplied request context is available at `globalThis.__CALL_ARGS__`. Context may include the canonical title aliases, year, selected audio preference and validated provider-specific ID mappings.

Returned candidates must:

- include `name`, `title`, `url`, `quality`, `type` and `provider`;
- include the exact `anilistId` and `episodeNumber`;
- use HTTPS URLs;
- use only actually observed resolution and subtitle information;
- return an empty array when identity mapping or playback resolution is ambiguous or fails.

The app must compare `anilistId` and `episodeNumber` against the active playback request before offering a candidate to MPV. It must not trust plugin-supplied metadata alone.

## Providers

- `allanime.js` — AllAnime GraphQL and internal player path.
- `anikage.js` — Anikage API and Koto/Rai source path.
- `anikoto.js` — Anikoto multisource AJAX, mapper and MegaPlay path.
- `anilight.js` — AniLight API and public MegaPlay path.
- `animeonsen.js` — AnimeOnsen OAuth/API and Meilisearch search flow, AniList-to-MAL verification, exact episode lookup, HLS variant and subtitle parsing.
- `animeworldindia.js` — Anime World India AniList title mapping, season-list episode IDs, WordPress episode API, Mystream session-cookie extraction and HLS variants.
- `animexin.js` — AnimeStream theme episode/mirror resolution with Vidstreaming AES-CBC, Dailymotion, YouTube Innertube, and shared Dood/OK.ru extractors.
- `animetoki.js` — AnimeToki exact title/episode mapping, cloud/drive folder traversal, workers.dev folder listing and verified MP4/MKV downloads.
- `anizone.js` — AniZone Alpine episode data, Livewire server selection, Vidstack tracks, EchoVideo HLS/direct sources and shared Dood extraction.
- `aniwaves.js` — AniWaves RC4/Base64 VRF, episode/server/source endpoints, EchoVideo and shared Dood extraction; BYSE challenge route deliberately unsupported.
- `miruro.js` — Miruro pipe API, exact episode/subtype/provider mapping, XOR+gzip response decoding, direct HLS relay URLs and source subtitles.
- `anichan.js` — AniChan episodes/servers API and direct HLS/MP4.
- `anikura.js` — AniKura title match and stream API.
- `anikuro.js` — AniKuro discovery, episode and normalized source APIs.
- `animeheaven.js` — AnimeHeaven episode gate and direct media.
- `anipm.js` — Ani.pm playback-bootstrap and Settlar media session.
- `animesaga.js` — AnimeSaga encrypted JSON and direct media paths.
- `anitusk.js` — Anitummy Fast MegaPlay route and AES-CBC payload.
- `animesalt.js` — AnimeSalt WordPress episode data, public MegaPlay/FirePlayer routes and shared Abyss AES-CTR HLS/MP4/Sora extraction.
- `fouranimo.js` — Zanix/FourAnimo tokenized episode API and cloud HLS sources.
- `animotvslash.js` — AniMoTVSlash mirror parsing and directly visible HLS.
- `anineko.js` — AniNeko server buttons and directly visible HLS/MP4.
- `animestream.js` — AnimeStream REST catalogue/episode APIs and locale HLS.
- `animostream.js` — Animostream Blogger animeData, shared Abyss/Dood/StreamTape/VidMoly extraction and direct HLS/MP4.
- `reanime.js` — AniList-to-ReAnime exact mapping, episode/server resolution, FlixCloud token exchange, subtitle extraction and native FlixProxy-compatible HLS sessions.
- `anilab.js`, `animepahe.js`, `animesogo.js`, `animesuge.js`, `anisnatch.js`, `aniwave.js`, `av1encodes.js`, `senshi.js` — provider-specific entries whose remaining host requirements and limitations are documented in the runtime guide.

See `docs/RAW_APP_ANIME_RUNTIME_INTEGRATION.md` for the host requirements and known limitations. The proposed Android WebView stream resolver contract is in `docs/RAW_APP_ANIME_WEBVIEW_BRIDGE_SPEC.md`.

## Current testing rollout

The root `manifest.json` currently enables **ReAnime only** for focused anime playback validation. The other 32 anime entries remain in the manifest with `enabled: false`, so RAW's repository loader must not download, register, or execute them during this test phase. Their JavaScript source files and Kotlin reference implementations are preserved; they are not being deleted.

All existing movie/TV provider enablement remains unchanged. Keep additional anime providers disabled until their provider-specific parity fixtures pass and their required RAW-native capabilities and real-device MPV playback are accepted. Passing repository fixtures alone is not a production-readiness signal.
