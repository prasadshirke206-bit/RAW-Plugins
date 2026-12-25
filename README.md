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

Anime uses getStreams(anilistId, "anime", season, episode). Identity is AniList. Every emitted anime candidate is bound to the selected AniList ID and exact episode number. Providers use a host-validated provider mapping or a unique exact title-alias match and fail closed when identity is ambiguous. Never mix TMDB and AniList identities. Each RAW Anime playback request starts two isolated QuickJS resolutions: one with translationMode="sub" and one with translationMode="dub". A provider invocation must return only the requested lane; "both" is rejected. The lanes have independent episode lookup, provider fallback, health scope, HLS preflight and cache identity.

Manga and novels use a separate content-provider contract in content-manifest.json. It is deliberately independent from the stream manifest and does not register video streams. Content modules export the methods declared by their manifest entry: search(request), getDetails(request), getChapterPages(request) for manga, and search(request), getDetailsBase(request), getChapters(request), getChapterContent(request) for novels. RAW dispatches these methods through an isolated QuickJS context and maps their validated data to its SearchProvider, DetailsProvider, ReaderProvider and NovelReaderProvider interfaces.

## Movie and TV catalogue

The Movie/TV catalogue is declared in `manifest.json`: 1TamilMV, 4KHDHub, 7Movies, Bingr, Bollyflix, Cinevood, FMovies, Freekz, HDHub4u, Movy, NetMirror (Net77), NetOut, RACZ, UHDMovies and VegaMovies. RAW Android reads this manifest dynamically; each provider script is downloaded and cached by its declared version. A manifest entry makes a provider available to the app, but does not guarantee upstream availability or real-device playback.

## Anime catalogue — GitHub QuickJS providers

Six JavaScript implementations derive from borovas-dev/animadroid, upstream commit f741f97f714a30cd3f02a871f7ad7cc544a199ea. AnimeOnsen and Animenosub are separate RAW QuickJS providers and are not derived from that project.

| Provider | Main workflow | Language / mode |
|---|---|---|
| HiAnime (hianime) | Search and episode-list API, sub/dub servers, Zoko decoding, HLS and subtitles | Japanese sub / English dub |
| KickAssAnime (kickassanime) | JSON search, paginated language-specific episodes, cat-player manifest, HLS audio renditions and WebVTT | Japanese sub / English dub |
| AnimeParadise (animeparadise) | Search/details/episode API, stream token, HLS parsing and subtitles | Sub-only |
| Shinden (shinden) | Episode pagination, player-load/show sequence with five-second delay, Polish track ranking and six host extractors | Polish |
| AniLibria (anilibria) | Official release API, exact episode ordinal and observed HLS qualities | Russian, sub-only |
| AnimeFire (animefire) | v3 API, season-aware episodes, legendado/dublado selection and HLS extraction. Upstream beta status retained | Brazilian Portuguese; beta |\n| AnimeOnsen (animeonsen) | RAW-specific AniList lookup and token-authenticated stream API | Audio mode unclassified; not counted as SUB/DUB without evidence |\n| Animenosub (animenosub) | AniList alias search, exact episode lookup, AJAX server discovery and six host extractors | Explicit per-server SUB/DUB labels only |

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

These are behavioral Kotlin-to-JavaScript ports, not byte-for-byte translations. Provider endpoints, parsing, request headers, episode selection, source resolution, language selection and subtitle extraction are retained where RAW's QuickJS host bridge provides equivalent capabilities. Anime playback is executed from the GitHub RAW-Plugins manifest again; the APK-native Animadroid streaming adapter is not part of the Anime playback registry.

Animadroid's full-screen interactive Cloudflare challenge flow is Android UI functionality not available inside RAW's standalone QuickJS provider. The ports detect the challenge and fail closed; they do not automate CAPTCHA or bypass access controls. Skip and UI metadata is not fabricated where RAW's stream-candidate/player interface cannot represent it. AnimeFire remains beta as upstream did.

A provider marked enabled can be invoked by RAW; that does not guarantee current upstream availability or successful real-device playback. AnimeOnsen stream resolution is available as a JavaScript provider, with its expiring bearer supplied by the native Android token manager. Animenosub has a JavaScript port of the current native title search, exact episode lookup, AJAX server discovery and six extractor families. They execute through the same isolated QuickJS host API as other RAW Anime plugins; only their provider scripts and host-owned bridges differ. The plugins do not automate interactive challenges or bypass access controls.

## Attribution and license

The anime derivative works are distributed under GPL-3.0. The upstream source commit, attributions and compatibility boundary are documented in providers/anime/NOTICE.md. The complete license text is in LICENSE and providers/anime/LICENSE. Retained native support modules and other third-party components remain subject to their applicable notices and terms.

## Manifests

The stream-provider catalogue is manifest.json:
https://raw.githubusercontent.com/prasadshirke206-bit/RAW-Plugins/main/manifest.json

The separate manga/novel content-provider catalogue is content-manifest.json:
https://raw.githubusercontent.com/prasadshirke206-bit/RAW-Plugins/main/content-manifest.json

## Security and stream quality

Provider code and returned URLs are untrusted. Enforce host timeouts, cancellation, response-size limits, HTTPS policy and provider isolation. Do not expose secrets or bypass CAPTCHA, authentication, DRM or other access controls. Only expose quality, audio and subtitle options observed from source responses, manifests or actual MPV tracks.

## Independent Japanese SUB / English DUB resolver lanes (1.14.4)

HiAnime and KickAssAnime accept exactly one translationMode per call: "sub" or "dub". RAW starts two separate provider-chain executions for the same AniList episode, one per mode. Each chain resolves the exact requested episode independently, and a provider must omit its lane when that exact episode has no matching source. Episode catalogue counts are never treated as a contiguous DUB prefix. A returned mode label is still only a provider declaration: RAW's HLS preflight must positively verify English audio before adding DUB to the UI, and MPV must expose a labelled English track at startup. An unlabeled native AAC track is not silently promoted to DUB. HiAnime can fall back to another configured server only within the same data-type (SUB stays SUB; DUB stays DUB).


The 1.14.0 manifest declares `animePlaybackModes` for every Anime provider. HiAnime, KickAssAnime and Animenosub are eligible for both lanes; AnimeParadise is SUB-only; AnimeOnsen, AniLibria, AnimeFire and Shinden are excluded from RAW's Japanese SUB / English DUB provider chain because this contract does not treat their current output as a verified supported lane. Animenosub now fetches the exact returned HLS/DASH manifest and emits DUB only when it explicitly advertises English audio; direct MP4 candidates with unknown audio inventory cannot create a DUB option. This avoids spending the DUB deadline on Russian, Portuguese, Polish or unclassified providers. The APK reads this capability metadata before making a provider call.

The two lanes have independent provider health scopes, preflight caches and fallback completion. A DUB provider failure cannot cancel or satisfy SUB, and a successful SUB provider cannot make the DUB option visible. KickAssAnime supports its cat-player manifests and VidStreaming, DuckStream and BirdStream source-response workflows; servers are resolved with bounded concurrency. Animenosub emits a candidate only when its explicit server label matches the requested lane; `Hindi Sub` is not treated as Hindi audio. AnimeParadise remains SUB-only. AnimeOnsen is not counted as either lane until audio language is positively identified. The selected KAA/HiAnime audio playlist is passed to MPV as an explicit external audio source with the provider's Referer/User-Agent headers; RAW's HLS proxy preserves those headers for nested playlist and segment requests. DUB still requires verified English audio from HLS/MPV evidence. This does not guarantee upstream availability or successful device playback.


## Independent anime episode catalogue contract (1.14.3)

KickAssAnime exports the optional Android-host entrypoint `getAnimeCatalogue(anilistId, context)`, declared on its provider entry as `animeCatalogueEntrypoint: "getAnimeCatalogue"`. The host supplies the context through `globalThis.__CALL_ARGS__` and requires the response identity fields `providerId`, numeric `anilistId`, `animeId` and `title`, plus `availabilityKnown` and `episodesByMode`. Each SUB/DUB row carries its own `number` and provider-native `providerEpisodeId`.

KickAssAnime reads the Japanese `ja-JP` and English `en-US` episode endpoints independently. Counts are derived from those exact lane-specific rows; a failed lane remains unknown and is never reported as zero. The Android app only displays lanes backed by exact provider episode IDs. HiAnime remains available in the independent playback resolver lanes, but it is not used as the catalogue source because its episode-mode availability requires per-episode server probing.


## KickAssAnime HLS track handling (1.14.5)

KickAssAnime returns the direct video variants when the selected Japanese or English audio rendition is a separate HLS playlist. RAW attaches that exact language playlist as an external audio source instead of asking MPV to interpret the provider's entire multivariant master twice. Subtitle extraction accepts indexed player fields beyond array index zero and allows additional serialized fields between `language`, `name`, and `src`.

The Android host validates suspicious image-looking HLS segments by payload signature. A filename such as `.ts.jpg` is not rejected when the bytes are MPEG-TS, but actual JPEG/PNG/GIF/WebP image sequences are rejected as neither video nor audio.


## KickAssAnime startup and exact episode binding (1.14.5)

For playback, the Android host passes the KAA show slug as `providerMediaId` and the lane-specific `ep-<number>-<slug>` as `providerEpisodeId`. The provider binds the show slug directly and uses the exact episode ID without repeating title search or fetching the full language episode catalogue. It validates the episode-number prefix before requesting the episode endpoint. Calls without an attached episode reference retain the canonical fallback path.

HLS audio language matching normalizes BCP-47 tags such as `en-US` and `ja-JP` to their base audio language, alongside `eng` and `jpn`. KAA playback resolves its supported cat-player HLS server first and returns immediately on the first valid source; only up to two remaining server fallbacks are attempted after failure.
