# RAW Plugins

Official JavaScript provider repository for the RAW Android app's movie and TV playback.

## Repository layout

```text
RAW-Plugins/
├── providers/
│   └── movie-tv/       # QuickJS movie and TV providers
├── extractors/         # Reusable native Kotlin hoster extractors
├── libraries/          # Shared native support modules
├── schemas/            # Manifest and stream-candidate contracts
├── docs/
└── tests/
```

## Runtime contract

All catalogue providers use the movie/TV contract:

```js
getStreams(tmdbId, mediaType, season, episode)
```

- Identity: TMDB.
- Entrypoint: `getStreams`.
- Runtime: QuickJS.
- Request context: `globalThis.__CALL_ARGS__`.
- `mediaType` is `movie` or `tv`.

The movie and TV provider scripts are maintained under `providers/movie-tv/` and referenced by `manifest.json`.

## Current movie and TV catalogue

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

The provider template is not a catalogue provider and deliberately returns no streams. Enabling a script only makes it eligible for execution; RAW must still validate the selected media identity and returned stream candidates. Real Android/MPV playback must be verified independently.

## Native support modules

The `extractors/` and `libraries/` directories retain reusable native Kotlin support modules. They are kept separate from the QuickJS provider catalogue and are not edited as part of the movie/TV provider scripts.

## Manifest

`manifest.json` is the repository catalogue consumed by RAW:

https://raw.githubusercontent.com/prasadshirke206-bit/RAW-Plugins/main/manifest.json

## Security and stream quality

Treat provider code and returned URLs as untrusted. Enforce timeouts, cancellation, response-size limits, HTTPS host policy, request budgets and per-provider isolation. Never expose app secrets or bypass CAPTCHA, authentication, DRM or other access controls.

Only report qualities, languages and subtitles observed in provider responses or media manifests. Unknown resolution must remain `Auto`; never fabricate selectable audio or subtitle tracks.
