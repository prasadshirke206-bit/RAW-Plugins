# Anime provider Kotlin → QuickJS parity audit

**Audit baseline:** `main` at `16f87f7fabdb31332bb6fa1142cd61a373aad960`  
**Scope:** stream-resolution behavior only. RAW owns AniList metadata and invokes `getStreams(anilistId, "anime", season, episode)`; provider browsing, detail pages, extension settings screens, and extension-specific catalogue UI are not required to be reproduced in a stream plugin.

## Migration gate

**Do not delete Kotlin anime sources yet.** Static source comparison shows that the current JavaScript ports are not all behavior-equivalent. The Kotlin tree is still the only reference for several hoster extractors and local proxy implementations.

A provider is eligible for Kotlin-source removal only when all of the following are true:

1. Every stream-resolution branch in the Kotlin source is either ported to JavaScript or deliberately replaced by a documented RAW-native host capability.
2. Request parameters, episode mapping, audio variants, subtitles, headers, cookies, quality parsing, fallback order, and error handling have regression fixtures.
3. No unresolved embed page is emitted as a playable URL.
4. The RAW host validates every candidate against the exact AniList ID and episode.
5. Device testing confirms HLS startup, sustained playback, subtitles, headers, seeking, and fallback on real media.
6. Any Android-only relay/browser capability required by the provider has a tested implementation in RAW itself.

No provider is marked fully verified by this audit. This is a static comparison; it is not a claim of live endpoint or MPV playback validation.

**Follow-up update (November 25, 2026):** PR #9 adds the shared Kotlin-compatible Abyss AES-CTR extractor to AnimeSalt and AniMoStream, including HLS/MP4/Sora, subtitle and legacy fallback handling. Its mocked QuickJS contract tests pass; both providers remain `PORTED_WITH_GAPS` until real-device playback is checked.

**Follow-up update (November 26, 2026, parity phase 1):** Anikage's JS port now covers live `PUBLIC_PROXY_URL` discovery, supported MegaPlay/VibePlayer direct-HLS routes, `embedOptions` label precedence, Kotlin subtitle filtering/token handling, and empty-`subTypes` defaults. AllAnime's JS source decoder now mirrors all five Kotlin prefix modes and unprefixed XOR probing. AniLight's JS MegaPlay flow now matches the Kotlin endpoint/query/referer, track filtering, and dynamic AES key/IV refresh. Mocked parity fixtures were added for these paths. The draft PR remains subject to a fresh CI run and real-device playback verification; native WebView and local relay gaps remain open.

**Follow-up update (November 26, 2026, parity phase 2):** The shared QuickJS runtime now includes EmbedSeek and StreamWish, plus GogoStream, OK.ru, Mp4Upload and Streamlare extractors derived from their Kotlin contracts. Its generic P.A.C.K.E.R. helper is retained without the Filemoon PoW/CAPTCHA extractor. Animostream and AllAnime bundle the shared runtime and the Synchrony deobfuscator required by StreamWish; AnimeSalt and AllAnime bundles are kept synchronized. AllAnime's internal clock resolver now covers MP4, HLS, adaptive iframe HLS/DASH and DASH video/audio rendition records. Anikoto now reproduces the Kotlin episode VRF and MegaPlay AES-CBC/HMAC-SHA256 90-second token, optional `s` query, ASS-first subtitle handling and intro/outro metadata. New mocked fixtures cover these branches. These remain `PORTED_WITH_GAPS` until all host-specific branches and real-device playback have been verified; Android WebView/loopback relay requirements remain native RAW work.
The branch CI run for commit `5401673698523b5714ce80c342274d3d0f3d51aa` passes `npm test` (68/68 tests, including generated-bundle drift validation and manifest enablement checks). This is mocked contract validation only, not live-provider or MPV playback verification.


**November 28, 2026 (RAW-native Anikage/Anikoto media relay pass):** RAW's Android QuickJS host now exposes the provider-scoped `RAW_HOST.createAnimeMediaProxy({url, headers, options})` facade. The host validates the active provider, AniList ID and exact episode before creating a loopback session. The approved JS options for this pass are `rewriteManifests: true` and, for Anikage's Neko server only, `stripMode: "anikage-png"`; native code rewrites HLS URI references and strips the original PNG IEND/CRC wrapper plus TS packet alignment bytes. Anikoto's QuickJS port validates the HLS response before using the native relay and proxies observed subtitle files. The original Kotlin files remain references. Static script syntax and pure transform checks pass; Android build and live-device playback are still pending.

## Enabled providers

| Provider | Status | Kotlin behavior not fully represented by JS |
|---|---|---|
| AllAnime | PORTED_WITH_GAPS | JS now mirrors all Kotlin XOR prefix modes and preserves internal `/apivtwo/` routing. It handles internal MP4, HLS, Crunchyroll-style adaptive HLS/DASH, DASH video/audio renditions, and mapped GogoStream, Dood, OK.ru, Mp4Upload, Streamlare and StreamWish hosts with mocked fixtures. Filemoon remains intentionally unsupported because the available Kotlin path requires a PoW/CAPTCHA challenge flow. Live endpoint and device playback verification remain outstanding. |
| Anikage | PORTED_WITH_GAPS | The JS port now prefers the API record's exact `anilistId`, paces request starts to the Kotlin client's 3/sec limit, uses the Kotlin DTO's `providerId` and nullable `isM3U8 == true` semantics, and routes HLS master/media playlists and observed subtitle files through RAW's identity-bound native media proxy. The Neko route uses a native bounded PNG IEND/CRC stripper and MPEG-TS 188-byte sync alignment, matching the original Android local-proxy behavior. Previously skipped special-CDN HLS URLs now use the same native relay. UniversalExtractor FlixCloud/Rabbit/MegaCloud embeds use RAW's native WebView resolver. All new paths still require live Android/MPV device verification. |
| Anikoto | PORTED_WITH_GAPS | JS matches the shared Kotlin `AnikotoRC4.encodeVrf` algorithm (RC4 key `simple-hash` → standard Base64 → URL encoding), plain `/filter?keyword=` search, optional MegaPlay `s` forwarding, AES-CBC source decryption, 90-second HMAC-SHA256 CDN token, referers, ASS-over-VTT preference and intro/outro metadata. The MegaPlay source lookup uses the duplicated `id` query parameters documented by the reusable Kotlin `MegaPlayExtractor` and no longer sends the unsupported `st=other` override that returned HTTP 400 in RAW logs. If static AES-CBC key/IV decryption fails, the JS port refreshes the literals from `lib/newclient.min.js` and retries once. HLS master/media playlists and observed subtitle files use RAW's identity-bound native media proxy. Unknown hoster embeds now hand off to RAW's native WebView resolver with the exact AniList ID/episode; verification pages return a user-action status and are not automatically solved. The full inherited `AnikotoTheme` extractor surface and real Android/MPV behavior remain unverified. |
| AnimeOnsen | PORTED_WITH_GAPS | JS ports client-credentials OAuth, the site-derived Meilisearch bearer, exact title mapping, API episode map/video lookup, subtitle language mapping and HLS variants through RAW's identity-bound media proxy. OAuth/search-token rotation, API schema drift and live Android playback remain unverified. |
| AnimeWorld India | PORTED_WITH_GAPS | JS ports language-aware advanced search, season-list JSON, episode ID mapping, `/wp-json/kiranime/v1/episode`, Mystream `sniff()` token extraction, PHPSESSID forwarding and HLS variant relay. The Kotlin source supports additional language/source-specific and player branches; live cookie/session behavior and Android playback remain unverified. |
| AnimeXin | PORTED_WITH_GAPS | JS ports exact-title/episode discovery, the Kotlin Vidstreaming AES-CBC `encrypt-ajax.php` flow and RAW-native WebView fallback for the Kotlin OK.ru, Dailymotion, Dood, GDrive and YouTube extractor families. The inherited `AnimeStream` theme's full search/episode selector and each extractor's quality/language behavior need fixture and device parity checks. |
| AnimeToki | PORTED_WITH_GAPS | JS ports WordPress title/episode lookup, Cloud/Drive folder listing and recursive folder traversal, workers.dev folder traversal and file resolution, natural sorting, and provider-bound direct media sessions. Kotlin's SessionWarmUpInterceptor, CloudExtractor response variants, worker tree edge cases and live long-timeout behavior still need parity fixtures/device verification. |
| AniZone | PORTED_WITH_GAPS | JS ports AniList title mapping, episode JSON extraction, 3/sec request pacing, CSRF/snapshot Livewire `setVideo` calls, Vidstack HLS and observed subtitle relays. Cumulative Livewire pagination, retry-on-419 state refresh, all title-dictionary encodings and audio/subtitle preference filtering are not fully ported; live device playback remains unverified. |
| AniWaves | PORTED_WITH_GAPS | JS ports Kotlin RC4 `simple-hash` VRF, AJAX episode/server/source selection, EchoVideo `getSources`, Dood and quality-file/HLS candidates, caption tracks and RAW-native numeric-HLS decoding/ENDLIST repair. The original ByseExtractor's EC attestation, proof-of-work and AES-GCM challenge path is deliberately not automated; BYSE embeds use native WebView and remain user-mediated when verification is required. PlaylistServer behavior and live device playback remain unverified. |
| AnimePahe | PORTED_WITH_GAPS | JS maps AnimePahe API search/release sessions to exact episodes, parses resolution buttons and delegates Kwik/paheWin playback to RAW's identity-bound native WebView. The Kotlin source's animepahe.pw, animepahe.com and animepahe.org mirrors are tried in order. Cloudflare verification is not automated; blocked pages require user-mediated browser completion. API/domain drift and live Android playback remain unverified. |
| AniWave | PORTED_WITH_GAPS | JS reuses the Kotlin `AnikotoTheme` RC4 VRF, title/episode/server AJAX flow, MegaPlay extraction and native HLS/image-wrapped segment relay. The Kotlin `AniWave (Unoriginal)` mirror list (animewave.to, aniwave.cz) is used by default; mirror endpoint parity and live playback remain unverified. |
| AV1Encodes | PORTED_WITH_GAPS | JS ports season/resolution episode lookup, download-page and DDL-token parsing, stream/download/DASH candidate construction and native WebView fallback. The Kotlin mirror list (av1encodes.com, animealpha.cc, av1please.com) is tried in order. Verification/ad-check behavior is user-mediated; mirror changes and live playback remain unverified. |
| AniLight | PORTED_WITH_GAPS | JS now follows Kotlin's duplicated `id` MegaPlay source query, fixed MegaPlay referers, arbitrary `data-id`, non-thumbnail track handling, `[Sub]`/`[Soft Sub]`/`[Dub]` labels, and AES-CBC key/IV refresh from `newclient.min.js`; mocked fixtures were added. Kotlin's WebView/Turnstile server resolver and native HLS relay for special CDN/audio renditions remain RAW-host capability gaps. |
| Miruro | PORTED_WITH_GAPS | JS ports the secure-pipe request/response decoding, provider/subtype mapping, proxy URL generation, and direct HLS/subtitle records. The JS port now forwards observed `type=embed` sources to RAW's native WebView bridge, while direct HLS continues through the Miruro relay. Kotlin still has additional base/watch-page warm-up and mirror/session behavior; its dedicated MegaCloud/RapidCloud extractors are not claimed as ported. Native DASH relay support and generic WebView candidate wiring are implemented, but real-device playback remains unverified. |
| AniChan | PORTED_WITH_GAPS | JS ports the AniList-ID → episode/server API flow and direct HLS/MP4/subtitle handling. Kotlin's supported embed URLs now call the RAW native WebView resolver from the JS port; the host returns session-bound HLS, non-DRM DASH or progressive candidates. Full PlaylistUtils feature parity, live endpoint behavior and real-device playback remain unverified. |
| AniKura | PORTED_WITH_GAPS | JS ports title mapping, episode lookup, stream API calls, and track parsing. Kotlin uses PlaylistUtils/M3U8 integration and has provider-side server/expiry preferences; the RAW port intentionally omits the extension's five-day demo gate, but playlist fallback behavior still needs parity fixtures. |
| AniKuro | PORTED_WITH_GAPS | Both use the same 12 normalized source endpoints. The Kotlin extension exposes all hosters and applies preferred/excluded server and audio-type settings; JS currently probes sequentially and stops after the first provider produces candidates. This is an intentional automation adaptation only if RAW's resolver contract confirms it. |
| AnimeSogo | PORTED_WITH_GAPS | JS now ports the Kotlin `AnikotoRC4.encodeAnimeSogoVrf` eight-stage exchange/RC4/reverse/Base64URL sequence, plain `/filter?keyword=` search, `data-ids` episode selection with `data-num`/`data-slug` fallback, the Sogo `a.server`/`div.server`/li link selectors, exact server lookup, and directly visible HLS/MP4/MegaPlay paths with mocked fixtures. Mapper use remains disabled as in the Kotlin subclass. The native playlist/key proxy, full AnikotoTheme extractor set, and real-device playback remain unverified. |
| AnimeSuge | PORTED_WITH_GAPS | JS now ports the Kotlin RC4 → Base64URL → cyclic byte-shift → Base64URL → ROT13 VRF, exact-title search, site ID and `data-ids` episode selection, server lookup, and observed direct HLS/MegaPlay resolution with mocked fixtures. The full AnikotoTheme extractor set, native playlist/key proxy, metadata preferences and real-device playback are not yet verified. |
| Senshi | PORTED_WITH_NATIVE_BRIDGE | JS mirrors the Kotlin AniList search → numeric anime ID → exact episode → remote embed ID flow, then calls RAW's native Senshi WebView bridge (`vendor.js` / `window.__oct.open`) with the Kotlin public endpoint fallback. Native loopback proxy decrypts `EM3U8v1:` AES-256-GCM master and child playlists, rewrites media/audio/key URIs, and normalizes image-labelled chunks to MPEG-TS. Android/MPV live playback, user-agent/session compatibility and endpoint availability remain unverified. |
| ReAnime | PORTED_WITH_NATIVE_BRIDGE | JS matches the Kotlin AniList/search/detail/episode/FlixCloud flow, exact AniList metadata binding, JSON5 embed extraction, dynamic/fallback 16-byte XOR mask, enc-dec token/stream exchanges and subtitle tracks. It creates RAW-owned sessions using the Kotlin FlixProxy manifest wrapper, token inheritance, PNG/WebP header stripping and XOR-after-header rule. Real device playback, native playlist/token behavior against the live site, preferences and skip-time metadata remain unverified. |
| AnimeHeaven | CLOSE_PENDING_DEVICE_TEST | The JS port reproduces the gate-key cookie request and the three direct-media discovery fallbacks (video source, download link, token reconstruction), while excluding the decoy host. It still needs comparison fixtures for cookie isolation, URL ordering, and request headers, plus device validation. |
| Ani.pm | PORTED_WITH_GAPS | JS reproduces playback bootstrap → Settlar session → embed session, key-proof header, subtitle extraction, and HLS parsing. Kotlin additionally sends videos and subtitle tracks through its local proxy; encrypted-key/playlist behavior must be proven equivalent or implemented natively. |
| AniSnatch | PORTED_WITH_GAPS | JS now loads the live site crypto config, ports Kotlin's SMC request encoding, shuffled 25-character chunks, token/authenticator construction, marker/XOR/gzip response decoder, exact AniList-title mapping, episode/server APIs, and visible direct HLS/MP4/MegaPlay source extraction with mocked fixtures. Kotlin's PlaylistUtils/M3u8Integration segment/key rewriting, the full extractor fallback set, server preferences and real-device playback remain incomplete. |
| AnimeSaga | PORTED_WITH_GAPS | JS preserves AniList mapping and encrypted response parsing, but Kotlin has Dood/VidHide extraction, multiple provider-specific embed branches, and a loopback proxy that rewrites playlist/segment URLs. Direct-only JS candidates do not replace those paths. |
| Anitummy (Anitusk) | PORTED_WITH_GAPS | JS now attempts Fast/MegaPlay, VidNest direct-media discovery, and both sub/dub on Kiwi (AnimePahe), Net (AnimeDao), and Ally (AllManga) API routes. Direct HLS/MP4 and visible captions are emitted. Protected Dood/VidHide/vidnest extractor branches and native HLS integration are still not equivalent; Cloudflare/session-denied routes fail closed. |
| AnimeSalt | PORTED_WITH_GAPS | JS handles episode/server-page parsing, public MegaPlay decryption, the Kotlin AS-CDN/FirePlayer POST → HLS flow, and shared Abyss AES-CTR plus VidMoly extraction (with mocked fixtures). The generic unknown-hoster fallback now uses RAW's native WebView bridge, which returns session-bound HLS, non-DRM DASH or progressive candidates. Dedicated Dood/StreamTape/Filemoon paths, special extractor behavior and real-device playback remain separate parity gaps. |
| FourAnimo / Zanix | PORTED_WITH_GAPS | JS handles page token, AJAX episode lookup, and the public M/R/ReCloud embed flow. Kotlin additionally rewrites playlists and segments through FourAnimoHlsServer, including special segment handling and referer forwarding. |
| AniMoTVSlash | PORTED_WITH_GAPS | JS parses the WordPress episode/iframe flow and extracts direct HLS. Kotlin also has Filemoon, StreamWish, VidHide, and Vidara extractors, as well as additional iframe routes. |
| AniNeko | PORTED_WITH_GAPS | JS parses server-video buttons and returns directly visible media. Kotlin also supports Dood/VidHide extraction and a loopback proxy for playlists and segments. |
| AnimeStream | PORTED_WITH_GAPS | JS follows Kotlin's season pagination, retains main/alternate-audio/hard-sub playlist routes, preserves audio-group masters, and inspects nested HLS playlists. It fails closed when a playlist requires an external encrypted-key URI. Kotlin's local proxy rewrites playlist/segment/key URLs and decrypts keys with a media-ID-derived AES key; that native capability remains unported. |
| Animostream | PORTED_WITH_GAPS | JS parses Blogger animeData/server arrays and now routes EmbedSeek and StreamWish through the shared QuickJS runtime, alongside Abyss, Dood, StreamTape and VidMoly. UniversalExtractor embed fallback now calls RAW's native WebView bridge; HLS, non-DRM DASH and progressive media are relayed through session-bound loopback URLs. Filemoon remains intentionally unsupported; live MPV playback remains unverified. Filemoon is intentionally not bundled because its available flow requires automated challenge/PoW verification. Real-device playback remains unverified. |

| AnimeGG | PORTED_WITH_GAPS | JS maps AniList titles to the Kotlin catalogue selectors, parses the episode links and iframe \`videoSources\` payload, and emits observed MP4/HLS candidates. Current hoster markup and real-device playback remain unverified. |
| Animenosub | PORTED_WITH_GAPS | JS reuses the AnimeStream API-compatible AniList/season/episode/locale flow, HLS playlist inspection and shared VidMoly/StreamWish extractors, with RAW native WebView fallback for supported session hosters. Encrypted-key HLS dependencies remain fail-closed; live locale coverage and MPV playback remain unverified. |
| AnimeParadise | PORTED_WITH_GAPS | JS maps AniList titles through the REST search API, resolves the exact episode UID/origin and streamLink, preserves observed subtitle metadata, and relays the HLS wrapper through RAW's native proxy. Live response schema and subtitle playback remain unverified. |
| AnimeTake | PORTED_WITH_GAPS | JS maps AniList titles, parses episode links and redirect-script functions, then delegates supported hosters to RAW's identity-bound WebView resolver. The full current redirect function set and real-device playback remain unverified. |

## Remaining parity gaps

Only AniLab remains implementation-blocked. Its Kotlin source must remain available until a legitimate official host-owned request-signing integration exists. RAW does not impersonate the official app or synthesize its request signature.

| Provider | Status | Remaining Kotlin behavior |
|---|---|---|
| AniLab | BLOCKED | Kyoto Player official-client request signing. Do not synthesize or impersonate the official signature. |
| AnimePahe | PORTED_WITH_GAPS | API session/episode mapping and native Kwik/paheWin WebView handoff are ported; Cloudflare/session verification remains user-mediated and live playback is unverified. |
| AniWave | PORTED_WITH_GAPS | AnikotoTheme RC4 VRF, AJAX episode/server mapping and native image-wrapped segment relay are ported; requires a configured HTTPS mirror because the original service is discontinued. |
| AV1Encodes | PORTED_WITH_GAPS | Season/resolution episode selection, DDL token and stream/DASH parsing are ported; alternate mirrors, verification pages and live playback remain unverified. |



## Kotlin source inventory

The repository contains **37 anime provider catalogue entries** and **76 Kotlin files** across the two anime source trees (`anime/providers/` and `src/eu/kanade/tachiyomi/animeextension/`). These include DTOs, filters, extractor classes, browser resolvers, and loopback proxy helpers—not just the top-level provider classes.

Do not mass-delete every `.kt` file in the repository. The root also contains shared extractor/library Kotlin sources used by the original extension sources. Remove anime Kotlin source only after its corresponding parity gate passes, and do not delete unrelated movie/TV or shared source code as part of an anime-only migration.

## Shared QuickJS extractor coverage update

The shared runtime at providers/anime/shared/extractors.js now contains reusable implementations for StreamWish, EmbedSeek, GogoStream, OK.ru, Mp4Upload, Streamlare, Abyss, Dood, StreamTape, VidMoly, VidHide and Vidara. These implementations are JavaScript runtime ports; the Kotlin source modules under extractors/ remain native reference implementations and are not imported directly by QuickJS.

| Enabled provider | Shared hoster extractors routed from its JS provider |
|---|---|
| AllAnime | GogoStream, Dood, OK.ru, Mp4Upload, Streamlare, StreamWish |
| AniMoStream | StreamWish, EmbedSeek, StreamTape, Dood, VidMoly, Abyss |
| AnimeSalt | VidMoly, Abyss, Dood, StreamTape |
| AniMoTVSlash | StreamWish, VidHide, Vidara, Abyss |
| AniNeko | VidHide, Dood |
| AnimeSaga | VidHide, Dood |
| Anitummy | VidHide, Dood, StreamWish, Vidara |

The shared source is now generated into standalone bundles for AllAnime, AniMoStream, AnimeSalt, AniMoTVSlash, AniNeko, AnimeSaga and Anitummy. The bundle generator and synchronization test both enumerate the same target files so a helper change cannot silently leave one of those bundles stale. Providers not listed here currently use direct/API routes or still have provider-specific hoster work outstanding; this does not imply that every provider requires the same hosters.

### Native libraries and host-only capabilities

| Native module/source | Role | QuickJS/RAW decision |
|---|---|---|
| libraries/synchrony | StreamWish script deobfuscation | The original asset is JavaScript and is bundled for the providers that need it |
| libraries/unpacker | P.A.C.K.E.R. and related player-script unpacking | Shared JS has a compatible unpacker subset; retain Kotlin until every consumer has parity tests |
| libraries/cryptoaes | AES helpers used by native extensions | Port only the exact provider-required algorithm to JS/WebCrypto with fixtures; do not assume API compatibility |
| libraries/m3u8server | Local playlist, segment and key proxy/rewrite integration | Requires a RAW-native Android bridge; ordinary QuickJS fetch cannot replace a loopback media proxy |
| extractors/universal-extractor | WebView-based browser/player execution and media URL detection | Implemented through RAW's native WebView resolver and loopback HLS/non-DRM DASH/progressive relay; real-device acceptance remains pending |
| extractors/dood-extractor, vidhide-extractor, vidara-extractor, streamwish-extractor, streamtape-extractor, vidmoly-extractor | Reusable host-specific extraction | Reuse the JS implementation where routed; native versions remain parity references |

The new VidHide port follows the visible packed-player script, HLS URL and caption-track path. The Vidara port follows its public /api/stream JSON POST and the distinct upns.pro hex/reverse/JSON response path. Both emit candidates only with the caller-supplied AniList ID and episode number and parse qualities from the returned HLS playlist. Their fixture tests validate the request shapes and candidate identity; they do not prove that current third-party endpoints are live or that MPV playback succeeds on a device.

The shared HLS parser discovers observed variants and subtitle references, but it is not a general replacement for provider-specific native proxies. RAW now has a native UniversalExtractor relay for captured HLS, non-DRM DASH and progressive media, including relative references and common DASH segment templates. Provider-specific encrypted-key proxies, special CDN transformations, browser-mediated user verification and live MPV playback remain separate parity gates.

Do not enable a provider merely because a shared extractor now exists. Its provider must still map the exact AniList title and episode, return real observed candidates, preserve headers/tracks, pass regression fixtures and undergo real Android/MPV playback validation.

## Required next implementation work

1. Port the missing direct-host extractor branches where they can be implemented and tested safely in QuickJS.
2. Add fixtures for every Kotlin API response shape and every supported stream type/audio/subtitle path.
3. Specify RAW-native interfaces for loopback HLS/key proxy and browser/session handoff. These cannot be implemented by an ordinary QuickJS provider script alone.
4. Add device-level playback results per provider and episode before moving a provider to `VERIFIED`.
5. Delete only the Kotlin files whose code has been replaced and whose dependencies are no longer referenced.

## Safety and resolver constraints

- Never return an embed page as an HLS/MP4 candidate.
- Do not bypass CAPTCHA, Turnstile, account authentication, DRM, or other access controls. A browser challenge requires a normal user-mediated browser/session handoff.
- Never invent quality, audio, or subtitle options. Emit only values observed from the provider response or media manifest.
- Preserve exact `anilistId` and `episodeNumber` on every emitted candidate, and validate both in the RAW host.
- Keep provider/source identity internal; RAW's resolver remains automatic and provider-transparent.


## Native WebView integration status

The Android host implementation and QuickJS adapter contract for UniversalExtractor are described in [RAW_APP_ANIME_WEBVIEW_BRIDGE_SPEC.md](RAW_APP_ANIME_WEBVIEW_BRIDGE_SPEC.md). The RAW media proxy now has provider-scoped AniWave image-wrapper stripping (PNG IEND/CRC plus TS sync alignment) and AniWaves numeric-byte HLS decoding/ENDLIST repair. These native transforms are covered by pure Kotlin tests; Android Gradle/device acceptance is still required. Source implementation is present, but provider live tests and MPV device playback are still required. No provider is promoted to `VERIFIED` based on this source integration alone.
