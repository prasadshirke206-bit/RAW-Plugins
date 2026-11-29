# RAW Plugins

Official repository of independently versioned JavaScript provider plugins for the RAW Android app.

## Repository layout

```text
RAW-Plugins/
├── providers/
│   ├── movie-tv/       # Existing QuickJS movie and TV providers
│   └── anime/          # QuickJS anime providers
│       ├── allanime.js
│       ├── anikage.js
│       ├── anikoto.js
│       └── anilight.js
├── anime/
│   └── providers/      # Original Kotlin source references; not edited by JS ports
├── extractors/         # Original reusable native Kotlin extractor sources
├── libraries/          # Original shared native Kotlin helpers
├── schemas/
├── docs/
└── tests/
```

## Runtime contracts

The existing movie/TV contract remains unchanged:

- Entrypoint: `getStreams(tmdbId, mediaType, season, episode)`
- Identity: TMDB
- Context: `globalThis.__CALL_ARGS__`

Anime has a separate contract:

- Entrypoint: `getStreams(anilistId, "anime", season, episode)`
- Identity: AniList
- Context: `globalThis.__CALL_ARGS__`
- Every emitted anime candidate carries `anilistId` and `episodeNumber`.

The same QuickJS engine and fetch bridge are used. The host must route anime through the anime argument contract and must validate candidate identity against the exact selected AniList title and episode. Do not pass a TMDB ID to an anime provider.

NetMirror (Net77) remains in the movie/TV catalogue but is disabled until RAW can hand off a legitimate, user-completed verification session. Its synthetic reCAPTCHA response path is not used.


## Anime port parity and Kotlin-source removal gate

The JS anime providers are still being brought to behavior parity with their original Kotlin implementations. See [`docs/ANIME_PROVIDER_PARITY_AUDIT.md`](docs/ANIME_PROVIDER_PARITY_AUDIT.md) for the provider-by-provider gaps and the conditions required before any Kotlin source is removed. The Kotlin sources remain reference material until those gates pass.

## Current anime conversion scope

The anime catalogue contains 33 provider entries, and all 33 are enabled in the manifest as requested. Thirty-two currently have non-placeholder QuickJS stream implementations at different parity stages; one entry (AniLab) remains catalogue-enabled but fail-closed until a legitimate official host-owned request-signing integration exists. Catalogue enablement does not imply playback readiness.

| Provider | Implemented in QuickJS | Known host/runtime boundary |
|---|---|---|
| AllAnime | AniList GraphQL resolution, all Kotlin XOR source modes, AES-GCM episode decoding, and `/apivtwo/clock.json` MP4, HLS, adaptive iframe HLS/DASH and DASH audio/video rendition parsing; mapped GogoStream, Dood, OK.ru, Mp4Upload, Streamlare and StreamWish extraction | Requires QuickJS WebCrypto. Filemoon is intentionally unsupported because the available route requires an automated challenge/PoW flow; native browser-only routes remain outside the plugin runtime |
| Anikage | Exact AniList-ID mapping, Kotlin-compatible 3/sec request pacing, providerId-based server/source lookup, Koto/Rai routes, proxy token resolution and native-relayed HLS | Neko's fake-PNG MPEG-TS segments use RAW's bounded native IEND/CRC stripping and TS sync alignment; special CDN and live device parity remain under test |
| Anikoto | Kotlin-compatible VRF episode-list signing, mirror/title matching, server/mapper fallback, corrected MegaPlay source lookup, AES-CBC decryption with live key/IV refresh, 90-second HMAC-SHA256 CDN token, ASS-first subtitles and intro/outro metadata | HLS/subtitles route through RAW's identity-bound native media proxy; unknown hosters can use the RAW native WebView resolver; inherited AnikotoTheme and real-device parity remain under test |
| AnimeOnsen | OAuth + Meilisearch exact title mapping, API episode/video lookup, mapped subtitles and native HLS quality candidates | API token rotation, current API schema and Android/MPV playback need live verification |
| AnimeWorld India | Language-aware WordPress search, season JSON, episode/player API, Mystream session token and native HLS relay | Other player/language branches and live cookie behavior still need device verification |
| AnimeXin | AnimeStream theme page lookup, Vidstreaming AES-CBC `encrypt-ajax.php` extraction and RAW-native WebView fallback for Kotlin embed families | Full inherited theme selectors and all dedicated extractor behaviors remain under parity audit |
| AnimeToki | WordPress episode links, recursive Cloud/Drive and workers.dev folder traversal, natural file ordering and native range media relay | CloudExtractor/session warm-up edge cases and long folder listings require live verification |
| AniZone | AniList title/episode mapping, 3/sec CSRF/snapshot Livewire server selection, Vidstack HLS and subtitle relay | Pagination, 419 retry state and full language/audio preference behavior remain under parity audit |
| AniWaves | Kotlin RC4 VRF, AJAX episode/server lookup, EchoVideo getSources, Dood, captions and native numeric-HLS transform | BYSE's EC-attestation/PoW gate is not automated; it requires user-mediated browser verification. Live playlist and device behavior remain unverified |
| AnimePahe | AnimePahe API search/release sessions, exact episode mapping, resolution-button parsing and native WebView handoff for Kwik/paheWin | Kotlin mirrors are tried in order; Cloudflare/session verification is user-mediated and live MPV playback still needs device verification |
| AniWave | AnikotoTheme RC4 VRF, title/episode/server AJAX flow, MegaPlay support and native HLS/image-wrapper relay | Uses the Kotlin mirror list (animewave.to, aniwave.cz); mirror endpoint parity and device playback remain unverified |
| AV1Encodes | Season/resolution episode lookup, DDL token parsing, stream/download/DASH and native hoster fallback | Kotlin mirrors (av1encodes.com, animealpha.cc, av1please.com) are tried in order; DDL schema, verification pages and live playback remain unverified |
| AnimeSuge | Kotlin-compatible RC4 → Base64URL → cyclic byte-shift → Base64URL → ROT13 VRF, exact-title search, `data-ids` episode lookup, server API lookup and direct HLS/MegaPlay paths | Shared AnikotoTheme extractor coverage, native playlist/key proxy, full metadata behavior and Android/MPV playback remain incomplete |
| Senshi | Kotlin AniList/title mapping, exact episode/embed lookup and sub/dub source selection; RAW-native `__oct.open()` resolver, `EM3U8v1:` AES-256-GCM playlist decoding and nested HLS/segment relay | Requires real Android/MPV playback verification and live endpoint validation |
| Re:ANIME | Kotlin AniList ID check, exact episode/server mapping, JSON5 embed parsing and enc-dec token/stream flow; RAW native FlixProxy-compatible manifest wrapper, token inheritance, PNG/WebP prefix stripping and repeating XOR | Android/MPV playback, live endpoint validation and original preferences/skip-time metadata remain to be verified |
| AnimeSogo | Kotlin `encodeAnimeSogoVrf` sequence, exact AniList title search, `data-ids` episode lookup, Sogo-specific server selectors, and visible direct HLS/MP4/MegaPlay sources | Native playlist/key proxy, full shared AnikotoTheme extractor coverage and Android/MPV playback remain incomplete |
| AniSnatch | Dynamic site-config SMC request encoder, shuffled/chunked API payloads, marker/XOR/gzip response decoding, AniList title mapping, exact episode/server lookup and visible direct HLS/MP4 sources | Kotlin playlist/segment/key rewriting, full hoster extractor parity, settings preferences and Android/MPV playback remain incomplete |
| AniLight | AniList-backed API lookup, episode matching, public MegaPlay embed, AES-CBC source parsing, HLS variants and subtitles | Non-MegaPlay routes relying on WebView/Turnstile require a host-provided browser capability; QuickJS does not emulate that browser |
| Miruro | AniList episode matching, secure-pipe envelope and XOR/gzip response decoding, provider/subtype fallback, rotating proxy configuration, direct HLS relay URLs and source subtitle tracks | Uses ordinary HTTP requests and fails closed on WAF/Cloudflare denial. Android-only embed extractors and local HLS relay are not emulated |
| AniChan | AniList ID → episodes/servers API, direct HLS/MP4 and subtitle tracks | Non-direct embed resolvers are omitted |
| AniKura | Exact AniList title mapping → episode/stream API, HLS/MP4 and tracks | Kotlin trial gate is not copied into RAW |
| AniKuro | Exact AniList alias search → episode API → normalized provider sources | Only normalized direct media URLs are emitted |
| AnimeHeaven | Exact title search → episode gate key → direct MP4/HLS | Only media URLs directly visible after the public gate request are emitted |
| Ani.pm | AniList API → playback bootstrap → Settlar session → HLS + subtitles | Uses public session endpoints; no native local proxy is emulated |
| AnimeSaga | AniList GraphQL → encrypted episodes/stream JSON → direct HLS/MP4 plus shared Dood and VidHide hoster extraction | Android local proxy still requires a RAW-native bridge |
| Anitummy | AniList episode → Fast MegaPlay + VidNest + Kiwi/Net/Ally sub/dub APIs, plus shared Dood, VidHide, StreamWish and Vidara extraction where embed URLs match | Native M3U8 playlist/segment integration remains a host gap; Cloudflare/session-denied routes fail closed |
| AnimeSalt | AniList title mapping, WordPress episode/server parsing, MegaPlay AES-CBC, AS-CDN/FirePlayer POST-to-HLS, and shared Abyss, VidMoly, Dood and StreamTape extraction | Filemoon and UniversalExtractor routes remain unsupported; native playlist-proxy capabilities remain RAW host work |
| FourAnimo | AniList title mapping → page token/AJAX episode list → M/R/ReCloud source endpoint | Only observed direct HLS playlists are returned |
| AniMoTVSlash | Exact title lookup → episode/mirror parsing → shared StreamWish, VidHide, Vidara and Abyss extraction plus direct media | Filemoon challenge path is intentionally unsupported; native HLS validation remains |
| AniNeko | Exact title lookup → episode/server buttons → shared Dood and VidHide extraction plus direct HLS/MP4 | Native loopback proxy and playlist/segment rewriting remain RAW host work |
| AnimeStream | Exact title mapping → paginated season/episode API → locale, alternate-audio and hard-sub HLS playlists | Streams requiring the native encrypted-key proxy are omitted |
| Animostream | AniList title matching, Blogger animeData season/server parsing, direct HLS/MP4, and shared Abyss, Dood, StreamTape, VidMoly, EmbedSeek and StreamWish extraction | UniversalExtractor and native playlist-proxy branches remain RAW host work; Filemoon challenge/PoW flow is intentionally unsupported |

The original Kotlin source files under `anime/providers/` remain unchanged. The JavaScript files are separate runtime ports, not a claim that every Android-only capability can be reproduced inside QuickJS.



## Anime provider completion batch (v1.4.2)

The combined batch includes the six requested adapters—AnimeOnsen, AnimeWorldIndia, AnimeXin, AnimeToki, AniZone and AniWaves—plus AnimePahe, legacy AniWave and AV1Encodes. It also includes AnimeGG, Animenosub, AnimeParadise and AnimeTake so the catalogue can be tested as one group.

| Provider | Ported behavior | Remaining acceptance gate |
|---|---|---|
| AnimeOnsen | OAuth token/session, API search, exact episode lookup and HLS source handling | Token refresh/error fixtures and live endpoint/device playback |
| AnimeWorldIndia | Catalogue/episode parsing, MyStream stream-code/session handling and native HLS relay | Confirm PHPSESSID/cookie continuity on Android and MPV playback |
| AnimeXin | AnimeStream API contract, Vidstreaming AES-CBC parameter/ID/source decryption, HLS variants and supported hoster routing | Validate each of the six Kotlin hoster branches and live device playback |
| AnimeToki | Cloud folder and worker-folder traversal, natural episode mapping and media relay | Verify cloud retry/session continuity, recursive folder edge cases and device playback |
| AniZone | Livewire snapshots, cursor pagination, server selection and HLS/subtitle relay | Verify Livewire 419 refresh, non-default server selection and device playback |
| AniWaves | VRF/API extraction, EchoVideo and Dood paths, numeric-byte HLS decoding and ENDLIST repair | BYSE verification remains user-mediated; validate segment headers and MPV playback |
| AnimePahe | Session/episode mapping and native Kwik/paheWin WebView handoff | Cloudflare/session verification remains user-mediated |
| AniWave | AnikotoTheme RC4 VRF, AJAX episode/server mapping and native image-wrapped segment relay | Requires a configured HTTPS mirror; verify image wrapper variants and device playback |
| AV1Encodes | Season/resolution selection, DDL token and stream/DASH parsing | Alternate mirrors, user verification and DASH playback |
| AnimeGG | AniList title mapping, episode links, iframe traversal and observed videoSources | Verify current embed markup and MP4/HLS playback |
| Animenosub | AnimeStream-compatible AniList episode/locale HLS and shared/native hoster paths | Encrypted-key playlist dependencies remain fail-closed; verify live locale coverage |
| AnimeParadise | REST search, exact episode/stream-link lookup, subtitle tracks and native HLS relay | Verify current streamLink wrapper and subtitle playback |
| AnimeTake | Catalogue/episode parsing, redirect-script hoster discovery and native WebView extraction | Verify all current redirect functions and user-mediated challenge paths |

The adapters are registered in the manifest and covered by separate regression fixtures. A passing JS fixture proves the extraction contract only; it does not prove a provider's live site is available or that a real Android/MPV session plays correctly. Keep the original Kotlin references until those acceptance gates pass.

## RAW-native anime media proxy

The Android host exposes a provider-scoped QuickJS facade:

```js
RAW_HOST.createAnimeMediaProxy({
  url: "https://provider.example/path/master.m3u8",
  headers: { Referer: "https://provider.example/" },
  options: { rewriteManifests: true }
});
```

The native host binds every returned loopback session to the current plugin ID, exact AniList ID, and episode number. It rewrites HLS playlist, child-playlist, key, subtitle, and segment references while retaining the approved upstream headers. For Anikage Neko, `options.stripMode = "anikage-png"` enables Kotlin-compatible fake-PNG/IEND/CRC removal and 188-byte TS alignment. AniWave uses `options.stripMode = "aniwave-image"` for PNG/JPEG/GIF wrapper detection and MPEG-TS alignment. AniWaves may set `decodeNumericHls` and `appendEndList` to reproduce its numeric-byte playlist decoder and Kotlin ENDLIST repair; both flags are provider-restricted. The QuickJS facade does not expose cookies or generic arbitrary local-file access. This bridge is native Android code in RAW; provider JS must fail closed when the required capability is unavailable.

## Shared anime extractor coverage

The reusable QuickJS layer lives in providers/anime/shared/extractors.js. It now includes StreamWish, EmbedSeek, GogoStream, OK.ru, Mp4Upload, Streamlare, Abyss, Dood, StreamTape, VidMoly, VidHide and Vidara. The generated standalone bundles and sync checks cover AllAnime, AniMoStream, AnimeSalt, AniMoTVSlash, AniNeko, AnimeSaga and Anitummy.

| Provider | Extractors reused |
|---|---|
| AllAnime | GogoStream, Dood, OK.ru, Mp4Upload, Streamlare, StreamWish |
| AniMoStream | StreamWish, EmbedSeek, StreamTape, Dood, VidMoly, Abyss |
| AnimeSalt | VidMoly, Abyss, Dood, StreamTape |
| AniMoTVSlash | StreamWish, VidHide, Vidara, Abyss |
| AniNeko | VidHide, Dood |
| AnimeSaga | VidHide, Dood |
| Anitummy | VidHide, Dood, StreamWish, Vidara |

The Kotlin modules in extractors/ and libraries/ remain native source references; QuickJS cannot import them as Kotlin. In particular, libraries/m3u8server and UniversalExtractor are host capabilities, not ordinary JS extractors: playlist/segment/key rewriting needs a RAW-native media proxy, while UniversalExtractor needs the Android WebView bridge. The Synchrony library is JavaScript and is bundled for the providers that use it; the P.A.C.K.E.R. JavaScript helper is a targeted compatibility port, not proof that every Kotlin unpacker consumer is migrated.

New VidHide and Vidara JS ports have mocked request/response fixtures. These tests confirm extraction contracts, AniList candidate identity and HLS variant parsing, but not live endpoint availability or real Android/MPV playback. Retain Kotlin references until all provider parity, native bridge and device playback gates pass.

## Quality and subtitle truthfulness

The plugins parse observed HLS variant resolutions and provider subtitle tracks. Unknown resolution remains `Auto`; they do not manufacture quality tiers or subtitles. RAW must inspect the selected manifest and MPV tracks before exposing verified playback settings.

## Manifest

`manifest.json` is the repository catalogue consumed by RAW.

https://raw.githubusercontent.com/prasadshirke206-bit/RAW-Plugins/main/manifest.json

## Security and provenance

Treat provider code and returned URLs as untrusted. Enforce timeouts, cancellation, response-size limits, HTTPS host policy, request budgets and per-provider isolation. Never expose app secrets. Do not bypass CAPTCHA, authentication, DRM or other access controls.

Original Kotlin source is retained under its own upstream attribution and Apache-2.0 terms; see `THIRD_PARTY_NOTICES.md` and `licenses/`.


## Pending implementations (catalogue-enabled, resolver fail-closed)

Only **AniLab** remains fail-closed. Its Kotlin source requires Kyoto Player official-client request signing; RAW does not synthesize or impersonate the official signature. The entry remains catalogue-enabled, but it must not be described as playable until a legitimate host-owned signing integration exists and is tested.

AnimePahe, AniWave and AV1Encodes now have non-placeholder QuickJS entrypoints. Their remaining Cloudflare verification, configured mirror availability, DDL behavior and device playback are documented as parity gaps, not as missing implementations.
