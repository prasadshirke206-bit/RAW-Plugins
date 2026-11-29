# RAW Plugins

Official JavaScript provider repository for the RAW Android app.

## Repository layout

```text
RAW-Plugins/
├── providers/
│   ├── movie-tv/       # TMDB movie and TV providers
│   └── anime/          # AniList anime providers
├── extractors/         # Reusable native Kotlin hoster extractors
├── libraries/          # Shared native support modules
├── schemas/            # Manifest and stream-candidate contracts
├── docs/
└── tests/
```

## Runtime contracts

### Movies and TV

```js
getStreams(tmdbId, mediaType, season, episode)
```

Identity is TMDB. `mediaType` is `movie` or `tv`. The request context is available through `globalThis.__CALL_ARGS__`.

### Anime

```js
getStreams(anilistId, "anime", season, episode)
```

Identity is AniList. Anime providers require the exact selected AniList ID and episode number in every emitted candidate. The RAW host supplies canonical title aliases and may supply a host-validated provider slug mapping in `globalThis.__CALL_ARGS__`. Providers use a unique exact title match when no mapping exists and fail closed on ambiguous matches.

The runtime contracts are separate. Never pass a TMDB ID to an anime provider or an AniList ID to a movie/TV provider.

## Current catalogue

### Movie and TV

- **4KHDHub** (`4khdhub`)
- **Bingr** (`bingr`)
- **Bollyflix** (`bollyflix`)
- **Cinevood** (`cinevood`)
- **Freekz** (`freekz`)
- **HDHub4u** (`hdhub4u`)
- **Movy** (`movy`)
- **NetMirror (Net77)** (`net77`)
- **UHDMovies** (`uhdmovies`)
- **VegaMovies** (`vegamovies`)

### Anime

- **AniKoto** (`anikoto`) — exact title/episode matching, source-server and mapper lookup, supported HLS/MP4 sources.
- **AnimeCube** (`animecube`) — donghua source, exact episode selection, Dailymotion/Rumble HLS/MP4 resolution; Chinese audio.
- **HiAnime** (`hianime`) — sub/dub server selection, VidPlay/Zoko extraction, HLS variants and observed subtitle tracks.

The provider manifest is the authoritative catalogue. A provider being enabled means it can be invoked; it does not guarantee that a source is currently available or that playback has passed real-device MPV testing.

## Native support modules

The `extractors/` and `libraries/` directories retain reusable native Kotlin support modules. They are separate from the QuickJS provider scripts and are not modified when provider catalogue entries are connected.

## Manifest

`manifest.json` is the repository catalogue consumed by RAW:

https://raw.githubusercontent.com/prasadshirke206-bit/RAW-Plugins/main/manifest.json

## Security and stream quality

Treat provider code and returned URLs as untrusted. Enforce timeouts, cancellation, response-size limits, HTTPS host policy, request budgets and per-provider isolation. Never expose app secrets or bypass CAPTCHA, authentication, DRM or other access controls.

Only report qualities, languages and subtitles observed in provider responses or media manifests. Unknown resolution must remain `Auto`; never fabricate selectable audio or subtitle tracks.
