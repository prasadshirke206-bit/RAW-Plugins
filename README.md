# RAW Plugins

Official JavaScript provider repository for the RAW Android app. The six Animadroid-derived anime adapters are distributed under GPL-3.0; see LICENSE and providers/anime/NOTICE.md. Other provider ports retain their original source-specific licensing and attribution.

## Repository layout

- providers/movie-tv: TMDB movie and TV providers (unchanged by reader-provider releases)
- providers/anime: AniList-bound anime stream providers
- providers/manga: Manga/Manhwa catalogue and page-reader plugins
- providers/novel: novel catalogue and chapter-content plugins
- extractors and libraries: reusable native Android support modules
- schemas and docs: runtime contracts and development documentation
- tests: manifest and provider contract tests

## Runtime contracts

Movies and TV use `getStreams(tmdbId, mediaType, season, episode)`. Identity is TMDB.

Anime uses `getStreams(anilistId, "anime", season, episode)`. Identity is AniList. Every emitted anime candidate is bound to the selected AniList ID and exact episode number. Providers use a host-validated provider mapping or a unique exact title-alias match and fail closed when identity is ambiguous. Never mix TMDB and AniList identities.

Manga/Manhwa and Novels use the additive `dispatchReader(action, payload)` entrypoint. The supported actions are `search`, `details`, `chapterPages`, and `chapterContent`. Manga/Manhwa providers implement `chapterPages`; Novel providers implement `chapterContent`. Each reader response is normalized and validated by the Android host. Reader plugins do not use or alter the video `getStreams` contract.

## Movie and TV catalogue

The Movie/TV catalogue is unchanged: 4KHDHub, Bingr, Bollyflix, Cinevood, Freekz, HDHub4u, Movy, NetMirror (Net77), UHDMovies and VegaMovies. Their manifest entries and provider scripts are preserved.

## Anime catalogue

The six active plugin adapters are HiAnime, KickAssAnime, AnimeParadise, Shinden, AniLibria and AnimeFire. They use AniList identity and preserve provider-specific episode selection and source resolution. HiAnime and KickAssAnime expose separate episode-specific Japanese SUB and English DUB server/locale requests. RAW must inspect the exact requested episode's candidate set; a mode from a previous episode must never be reused.

The app still contains older native-only anime scraper implementations (including AnimeOnsen, Animenosub, Anikage, AniLight, AnimeSalt and DesiDub). They are not removed by this release: they are legacy/dormant implementations pending individual JavaScript parity ports and real-device verification. Do not delete those native sources until each replacement has passed provider-by-provider parity checks.

## Manga and novel reader catalogue

| Provider | Actions | Notes |
|---|---|---|
| MangaK | search, details, chapterPages | Next.js title/chapter metadata and page images |
| MangaFreak | search, details, chapterPages | HTML catalogue, chapter list and image reader |
| NovelBuddy | search, details, chapterContent | API-backed novel metadata and text chapters |

These are ports of the RAW native provider behaviour, not byte-for-byte Kotlin translations. Provider endpoints and returned schemas can change; a plugin being enabled does not guarantee upstream availability.

## Compatibility and security

The reader entrypoint is additive. Existing Movie/TV and Anime `getStreams` scripts continue to load through the same QuickJS engine and repository. Reader plugins are registered only for the declared media type and are isolated from video provider resolution.

Provider code and returned URLs are untrusted. Enforce host timeouts, cancellation, response-size limits, HTTPS policy and provider isolation. Do not expose secrets or bypass CAPTCHA, authentication, DRM or other access controls. Only expose qualities, audio and subtitle options observed from provider responses, manifests or actual MPV tracks.

## Manifest

`manifest.json` is the authoritative catalogue consumed by RAW:
https://raw.githubusercontent.com/prasadshirke206-bit/RAW-Plugins/main/manifest.json

## Attribution and licensing

The Animadroid-derived anime adapters are distributed under GPL-3.0. Their upstream source commit and attribution are documented in providers/anime/NOTICE.md. The Manga/Novel ports are adapted from RAW's native provider implementations and remain subject to the source projects and applicable terms.
