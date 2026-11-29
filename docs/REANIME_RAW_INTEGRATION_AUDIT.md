## ReAnime — RAW integration audit (2026-11-29)

### Confirmed in the current RAW Android project snapshot

- The QuickJS host exposes `__raw_create_media_proxy(url, headersJson, optionsJson)` through `HostFunctions.kt` and injects a convenience wrapper at `globalThis.RAW_HOST.createAnimeMediaProxy` in `JsBindings.kt`.
- `RawPluginRuntime.kt` creates a `RawAnimeMediaProxyManager`, passes it to `HostFunctions`, and validates proxy URL ownership against provider ID, AniList ID, and episode identity.
- `RawAnimeMediaProxyManager.kt` already recognizes provider ID `reanime`, limits its special transform options to ReAnime, validates the 16-byte XOR mask, permits only the exact `https://enc-dec.app/api/parse-flixcloud` wrapper endpoint, supports token query inheritance, wraps manifests, rewrites HLS playlist URIs, strips PNG/WebP headers, XOR-decodes segments, and repairs malformed ReAnime bandwidth values.
- `RawAnimeMediaProxyTransforms.kt` contains the ReAnime segment decode and bandwidth normalization functions.

### Android runtime integration confirmed in the uploaded RAW project snapshot

- `RawPluginRepository.readProviderDefinitions` reads each manifest entry's `enabled` flag and filters providers by requested media type before downloading provider scripts.
- `RawPluginExtensionSynchronizer.ensureReady(ANIME)` registers only the anime definitions returned by that enabled-provider filter.
- `RawPluginExtensionDescriptorFactory` maps `supportedTypes: ["anime"]` to RAW's `MediaType.ANIME`.
- `RawPluginRuntime` exposes `__raw_create_media_proxy` to QuickJS and validates loopback proxy ownership against provider ID, AniList ID and episode identity.

Therefore, publishing the manifest with only ReAnime enabled is the correct isolation mechanism for this RAW app snapshot. A full refresh is needed to prune any previously registered anime providers after the manifest update; the next normal repository sync should then load ReAnime alone.

### Source parity items still requiring full line-by-line verification

- Kotlin's ReAnime includes broader catalogue behavior (popular, latest, filters, details, episodes, preferences, filler handling, language/audio selection and hoster ordering). The RAW JS entrypoint is a playback resolver only; determine the intended RAW feature scope rather than assuming those catalogue methods are part of the stream runtime contract.
- Confirm Kotlin's complete video/hoster resolution and exact parallel/serial behavior against JS. In particular, compare preferred audio/server behavior and subtitle formats; the current JS port uses a preferred-server ordering hint and proxies subtitle tracks as VTT.
- Confirm native proxy options match FlixProxyServer behavior for both master and child manifests, relative URLs, token inheritance, subtitle formats, retries/timeouts and HTTP response lifecycle.


### 2026-11-29 Logcat diagnosis and resolver correction

The supplied logs confirm that the isolation rollout reached the tested RAW app: at 12:08 the anime synchronizer reports `registered=1 providers=[raw-plugins:reanime]`. The earlier 11:28 lines starting several anime providers belong to the prior run; they are not the cause of the later ReAnime-only failure.

The ReAnime-only runs fail before any FlixCloud embed or native proxy work:

- AniList `195604`, season 2 episode 10: ReAnime was called with absolute episode 180, but the selected ReAnime catalogue entry did not contain episode 180.
- AniList `195604`, season 2 episode 1: the same mismatch occurred for absolute episode 171.
- AniList `21` (One Piece), across several seasons: the resolver stopped with `ReAnime exact title maps to multiple site IDs` before validating which catalogue record actually carries AniList ID 21.

The provider branch now addresses these two pre-extraction failures:

1. Search no longer assumes an exact title must produce one site slug. It collects exact-title catalogue candidates, checks each candidate's detail endpoint, and accepts only a detail record whose `anilist_id` exactly equals the selected AniList ID. AniList IDs exposed in result metadata or `/bx{AniListId}-...` cover-image paths are used as ordering hints only; detail metadata remains the final check.
2. If multiple site slugs carry the same AniList ID, the resolver fetches each verified slug's episode list and uses exact episode availability to disambiguate. It prefers a provenance-backed absolute-episode match; otherwise it uses the exact season-local episode. It fails closed when multiple slugs still contain the same requested episode and no unique identity hint exists.
3. Episode lookup first tries an explicitly provenance-backed absolute episode number. If that exact episode is absent from this ReAnime catalogue entry, it retries the exact season-local number. The provider still returns the host-requested canonical `episodeNumber` in its candidate so RAW's identity validator remains unchanged; only the upstream ReAnime episode/server lookup uses the selected site episode's `episodeId`.

**Required small RAW Android companion change:** `RawPluginCallContextFactory` must pass the canonical season-local episode separately as `seasonEpisode`, while leaving the existing `episode` / `episodeNumber` fields untouched for the host's canonical absolute-episode contract. The accompanying patch updates that factory and its unit test. It does not change movie/TV calls or the native proxy.

### Validation status after the correction

- GitHub manifest/test suite has ReAnime fixtures for different-AniList duplicate titles, duplicate slugs sharing the same AniList ID, exact episode-based slug selection, and cross-season absolute-to-local episode fallback.
- Latest GitHub Actions run: 98 tests passed, 0 failed.
- The current code changes are committed to the open ReAnime-only test PR. A passing workflow run for these latest commits and Android/device playback are still required; the earlier green workflow runs predate these resolver changes.
- The Android companion patch applies cleanly to the `RAWoriginal` project snapshot, but the Android Gradle test/build has not been run here.

### Required verification gates before enabling in production

1. Node parity tests cover all JS mapping, exact episode, embed JSON5, token/stream payload and proxy options.
2. Android unit tests cover proxy session ownership, request target allowlisting, HLS URI rewriting/token inheritance, PNG/WebP stripping, XOR only when image-wrapped, content-length/content-type handling and bandwidth repair.
3. Device test captures the native proxy session URL and confirms master manifest, child playlist, media segments, subtitle fetch, seek/rebuffer and sustained MPV playback.
4. Confirm candidate identity is the exact AniList ID + selected episode; no fallback to approximate title or inferred episode number.

**Current rollout: ReAnime is the only publisher-enabled anime provider in `manifest.json`; the other 26 anime providers are retained but disabled for this test phase. Movie/TV provider flags are unchanged. Infrastructure exists in RAW; parity and live device playback are not yet proven. Do not describe ReAnime as fully working until all four gates pass.**
