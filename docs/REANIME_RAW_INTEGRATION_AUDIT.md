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

### Required verification gates before enabling in production

1. Node parity tests cover all JS mapping, exact episode, embed JSON5, token/stream payload and proxy options.
2. Android unit tests cover proxy session ownership, request target allowlisting, HLS URI rewriting/token inheritance, PNG/WebP stripping, XOR only when image-wrapped, content-length/content-type handling and bandwidth repair.
3. Device test captures the native proxy session URL and confirms master manifest, child playlist, media segments, subtitle fetch, seek/rebuffer and sustained MPV playback.
4. Confirm candidate identity is the exact AniList ID + selected episode; no fallback to approximate title or inferred episode number.

**Current rollout: ReAnime is the only publisher-enabled anime provider in `manifest.json`; the other 26 anime providers are retained but disabled for this test phase. Movie/TV provider flags are unchanged. Infrastructure exists in RAW; parity and live device playback are not yet proven. Do not describe ReAnime as fully working until all four gates pass.**
