# RAW Plugins

Official JavaScript provider repository for the RAW Android app. The Animadroid-derived anime subtree is distributed under GPL-3.0; see LICENSE and providers/anime/NOTICE.md. Retained third-party modules remain subject to their own notices.

## Repository layout

- providers/movie-tv: TMDB movie and TV providers
- providers/anime: AniList-bound Animadroid-derived JavaScript ports
- providers/manga: Manga search, details, chapter index and page-reader plugins
- providers/novel: Novel search, catalogue, details and chapter-content plugins
- extractors and libraries: reusable native Android support modules
- schemas and docs: runtime contracts and development documentation
- tests: manifest and provider contract tests

## Runtime contracts

Movies and TV use getStreams(tmdbId, mediaType, season, episode). Identity is TMDB.

Anime uses getStreams(anilistId, "anime", season, episode). Identity is AniList. Every emitted anime candidate is bound to the selected AniList ID and exact episode number. Providers use a host-validated provider mapping or a unique exact title-alias match and fail closed when identity is ambiguous. Never mix TMDB and AniList identities.

Manga and novels use independent content entrypoints that receive one host-owned JSON object through globalThis.__CALL_ARGS__. Supported operations are search, getDetails, getChapterPages, getChapterContent, getPopular and getLatest. These are not stream candidates and are not passed through getStreams. RAW binds each result to the plugin's source ID and the user-selected chapter ID. The existing TMDB/AniList getStreams contracts remain unchanged.

## Movie and TV catalogue

The Movie/TV catalogue is unchanged: 4KHDHub, Bingr, Bollyflix, Cinevood, Freekz, HDHub4u, Movy, NetMirror (Net77), UHDMovies and VegaMovies. Their manifest entries and provider scripts are preserved in this update.

## Anime catalogue — Animadroid ports

All six anime implementations derive from borovas-dev/animadroid, upstream commit f741f97f714a30cd3f02a871f7ad7cc544a199ea.

| Provider | Main workflow | Language / mode |
|---|---|---|
| HiAnime (hianime) | Search and episode-list API, sub/dub servers, Zoko decoding, HLS and subtitles | Japanese sub / English dub |
| KickAssAnime (kickassanime) | JSON search, paginated language-specific episodes, cat-player manifest, HLS audio renditions and WebVTT | Japanese sub / English dub |
| AnimeParadise (animeparadise) | Search/details/episode API, stream token, HLS parsing and subtitles | Sub-only |
| Shinden (shinden) | Episode pagination, player-load/show sequence with five-second delay, Polish track ranking and six host extractors | Polish |
| AniLibria (anilibria) | Official release API, exact episode ordinal and observed HLS qualities | Russian, sub-only |
| AnimeFire (animefire) | v3 API, season-aware episodes, legendado/dublado selection and HLS extraction | Brazilian Portuguese; beta |

The AniKoto and AnimeCube implementations have been removed. The previous HiAnime code has been replaced in-place while retaining the hianime ID.

## Manga and novel catalogue

| Provider | Operations | Content |
|---|---|---|
| MangaK (mangak) | search, getDetails, getChapterPages | Manga metadata, chapter index and page images |
| MangaFreak (mangafreak) | search, getDetails, getChapterPages | Manga metadata, chapter index and page images |
| NovelBuddy (novelbuddy) | search, getPopular, getLatest, getDetails, getChapterContent | Novel catalogue, chapter index and text content |

The MangaK, MangaFreak and NovelBuddy Kotlin source integrations remain available in RAW as compatibility fallbacks while the JavaScript ports are verified on real devices. Content plugins are loaded lazily by media type; they are not registered as video stream providers.

## Port and compatibility notes

These are behavioral Kotlin-to-JavaScript ports, not byte-for-byte translations. Provider endpoints, parsing, request headers, episode selection, source resolution, language selection and subtitle extraction are retained where RAW's QuickJS host bridge provides equivalent capabilities.

Animadroid's full-screen interactive Cloudflare challenge flow is Android UI functionality not available inside RAW's standalone QuickJS provider. The ports detect the challenge and fail closed; they do not automate CAPTCHA or bypass access controls. Skip and UI metadata is not fabricated where RAW's stream-candidate/player interface cannot represent it. AnimeFire remains beta as upstream did.

A provider marked enabled can be invoked by RAW; that does not guarantee current upstream availability or successful real-device MPV playback.

## Attribution and license

The anime derivative works are distributed under GPL-3.0. The upstream source commit, attributions and compatibility boundary are documented in providers/anime/NOTICE.md. The complete license text is in LICENSE and providers/anime/LICENSE. Retained native support modules and other third-party components remain subject to their applicable notices and terms.

## Manifest

manifest.json is the authoritative catalogue consumed by RAW:
https://raw.githubusercontent.com/prasadshirke206-bit/RAW-Plugins/main/manifest.json

## Security and stream quality

Provider code and returned URLs are untrusted. Enforce host timeouts, cancellation, response-size limits, HTTPS policy and provider isolation. Do not expose secrets or bypass CAPTCHA, authentication, DRM or other access controls. Only expose quality, audio and subtitle options observed from source responses, manifests or actual MPV tracks.
