# RAW Plugins

Official JavaScript provider repository for the RAW Android app. The Animadroid-derived anime subtree is distributed under GPL-3.0; see LICENSE and providers/anime/NOTICE.md. Retained third-party modules remain subject to their own notices.

## Repository layout

- providers/movie-tv: TMDB movie and TV providers
- providers/anime: AniList-bound Animadroid-derived JavaScript ports
- providers/content: QuickJS manga and novel content providers
- extractors and libraries: reusable native Android support modules
- schemas and docs: runtime contracts and development documentation
- tests: manifest and provider contract tests

## Runtime contracts

Movies and TV use getStreams(tmdbId, mediaType, season, episode). Identity is TMDB.

Anime uses getStreams(anilistId, "anime", season, episode). Identity is AniList. Every emitted anime candidate is bound to the selected AniList ID and exact episode number. Providers use a host-validated provider mapping or a unique exact title-alias match and fail closed when identity is ambiguous. Never mix TMDB and AniList identities.

Manga and novels use a separate content-provider contract in content-manifest.json. It is deliberately independent from the stream manifest and does not register video streams. Content modules export the methods declared by their manifest entry: search(request), getDetails(request), getChapterPages(request) for manga, and search(request), getDetailsBase(request), getChapters(request), getChapterContent(request) for novels. RAW dispatches these methods through an isolated QuickJS context and maps their validated data to its SearchProvider, DetailsProvider, ReaderProvider and NovelReaderProvider interfaces.

## Movie and TV catalogue

The Movie/TV catalogue is unchanged: 4KHDHub, Bingr, Bollyflix, Cinevood, Freekz, HDHub4u, Movy, NetMirror (Net77), UHDMovies and VegaMovies. Their manifest entries and provider scripts are preserved in this update.

## Anime catalogue — Animadroid ports and RAW-native adapters

Six anime implementations derive from borovas-dev/animadroid, upstream commit f741f97f714a30cd3f02a871f7ad7cc544a199ea. AnimeOnsen and Animenosub are separate RAW-native adapters and are not derived from that project.

| Provider | Main workflow | Language / mode |
|---|---|---|
| HiAnime (hianime) | Search and episode-list API, sub/dub servers, Zoko decoding, HLS and subtitles | Japanese sub / English dub |
| KickAssAnime (kickassanime) | JSON search, paginated language-specific episodes, cat-player manifest, HLS audio renditions and WebVTT | Japanese sub / English dub |
| AnimeParadise (animeparadise) | Search/details/episode API, stream token, HLS parsing and subtitles | Sub-only |
| Shinden (shinden) | Episode pagination, player-load/show sequence with five-second delay, Polish track ranking and six host extractors | Polish |
| AniLibria (anilibria) | Official release API, exact episode ordinal and observed HLS qualities | Russian, sub-only |
| AnimeFire (animefire) | v3 API, season-aware episodes, legendado/dublado selection and HLS extraction. Upstream beta status retained | Brazilian Portuguese; beta |

The AniKoto and AnimeCube implementations have been removed. The previous HiAnime code has been replaced in-place while retaining the hianime ID. AnimeOnsen obtains its short-lived bearer from RAW's native token manager; its client credential is not embedded in this repository. Animenosub runs its search, episode lookup and extractor workflow in one isolated QuickJS invocation so the host's per-invocation cookie session is reused across its requests.

## Content catalogue — manga and novels

The reading providers are listed in the separate content manifest (content-manifest.json):

| Provider | Media | Main workflow |
|---|---|---|
| MangaK | Manga | Search API, Next.js title metadata, versioned chapter index and chapter-page image extraction |
| MangaFreak | Manga | HTML search, manga details/chapter list parsing and reader-page image extraction |
| NovelBuddy | Novel | Search, popular/latest feed APIs, title details, deferred chapter-list loading and chapter content extraction |

Manga chapter IDs are represented by the chapter URL so a reader request remains resolvable across isolated JavaScript executions and app-process restarts. NovelBuddy exposes a deferred details method so title metadata can be rendered before its chapter list is loaded. Android retains the previous native implementations as a compatibility fallback for an enabled provider whose JavaScript module or upstream request fails. Disabling a provider in RAW prevents both the JavaScript adapter and its native fallback from starting.

## Port and compatibility notes

These are behavioral Kotlin-to-JavaScript ports, not byte-for-byte translations. Provider endpoints, parsing, request headers, episode selection, source resolution, language selection and subtitle extraction are retained where RAW's QuickJS host bridge provides equivalent capabilities.

Animadroid's full-screen interactive Cloudflare challenge flow is Android UI functionality not available inside RAW's standalone QuickJS provider. The ports detect the challenge and fail closed; they do not automate CAPTCHA or bypass access controls. Skip and UI metadata is not fabricated where RAW's stream-candidate/player interface cannot represent it. AnimeFire remains beta as upstream did.

A provider marked enabled can be invoked by RAW; that does not guarantee current upstream availability or successful real-device playback. AnimeOnsen stream resolution is available as a JavaScript provider, with its expiring bearer supplied by the native Android token manager. Animenosub has a JavaScript port of the current native title search, exact episode lookup, AJAX server discovery and six extractor families. The native Kotlin implementations remain in the APK as compatibility fallbacks for search/details and as a reference until real-device playback parity is confirmed; the plugin does not automate interactive challenges or bypass access controls.

## Attribution and license

The anime derivative works are distributed under GPL-3.0. The upstream source commit, attributions and compatibility boundary are documented in providers/anime/NOTICE.md. The complete license text is in LICENSE and providers/anime/LICENSE. Retained native support modules and other third-party components remain subject to their applicable notices and terms.

## Manifests

The stream-provider catalogue is manifest.json:
https://raw.githubusercontent.com/prasadshirke206-bit/RAW-Plugins/main/manifest.json

The separate manga/novel content-provider catalogue is content-manifest.json:
https://raw.githubusercontent.com/prasadshirke206-bit/RAW-Plugins/main/content-manifest.json

## Security and stream quality

Provider code and returned URLs are untrusted. Enforce host timeouts, cancellation, response-size limits, HTTPS policy and provider isolation. Do not expose secrets or bypass CAPTCHA, authentication, DRM or other access controls. Only expose quality, audio and subtitle options observed from source responses, manifests or actual MPV tracks.

## Episode-level Japanese SUB / English DUB behaviour (1.12.1)

HiAnime and KickAssAnime accept a host request with translationMode: "both". Each provider resolves title identity and the relevant episode catalogue once, then independently attempts the exact requested episode's Japanese and English presentation. A provider must omit a lane when the exact episode has no matching source; episode catalogue counts are never treated as a contiguous DUB prefix. A returned mode label is still only a provider declaration: RAW's HLS preflight must positively verify English audio before adding DUB to the UI, and MPV must expose a labelled English track at startup. An unlabeled native AAC track is not silently promoted to DUB. HiAnime can fall back to another configured server only within the same data-type (SUB stays SUB; DUB stays DUB).

This reduces duplicated search/episode-list work in RAW's dual-mode provider path. KickAssAnime also supports its cat-player manifests and the native VidStreaming, DuckStream and BirdStream encrypted source-response workflows; provider servers are resolved with bounded concurrency. Animenosub emits a SUB or DUB lane only from an unambiguous explicit server label; `Hindi Sub` is not treated as Hindi audio. Other language names are not fabricated as supported RAW SUB/DUB lanes. It does not guarantee that an upstream source is online or that a returned URL will pass device playback validation.
