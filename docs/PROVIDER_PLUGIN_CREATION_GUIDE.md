# RAW Provider Plugin Creation Guide

## Runtime

- Engine: QuickJS, ES2020-compatible.
- API version: 1.
- Entrypoint: `getStreams`.
- Request context: `globalThis.__CALL_ARGS__`.
- Return value: an array of stream candidates.

Do not assume Node.js APIs exist. Use only the host-provided QuickJS APIs and networking bridge. Provider files must fail closed when input identity or a stream cannot be resolved.

## Movie and TV contract

```js
getStreams(tmdbId, mediaType, season, episode)
```

Identity is TMDB. The first argument must be the canonical TMDB ID for the selected movie or TV series. `mediaType` is `movie` or `tv`. For TV, preserve the requested season and episode exactly.

The host context is available through `globalThis.__CALL_ARGS__`. The host must independently enforce equality with the active playback identity; never rely only on a provider's own assertion.

## Stream candidate

Required fields: `name`, `title`, `url`, `quality`, `type`, `provider`.

Optional fields: `language`, `headers`, `subtitles`.

See `schemas/stream-candidate.schema.json`.

## Quality and track truthfulness

Canonical quality tiers: 2160p, 1440p, 1080p, 720p, 480p, 360p, 240p and 144p.

Only emit a resolution parsed from a provider response or manifest. Unknown resolution must remain `Auto`. Never fabricate audio languages or subtitles. RAW must verify manifests and MPV tracks before presenting selectable playback settings.

## Network and runtime requirements

Use only the host-provided QuickJS networking bridge and APIs. Respect host request timeouts, cancellation, response-size limits and provider isolation. A provider must not assume that native Android APIs or local proxy services are directly available inside QuickJS.

## Security

- Enforce HTTPS and the host's allowed-host policy.
- Reject localhost, private-network, `file:`, `content:` and cleartext HTTP targets by default.
- Do not expose OAuth, Supabase, API or signing secrets to plugins.
- Do not bypass CAPTCHA, DRM, authentication or access controls.
- Do not allow plugins to override canonical media identity.

## Release checklist

1. Manifest schema and provider file paths validate.
2. Movie/TV provider entries and scripts are reviewed for unintended changes.
3. Provider scripts pass QuickJS syntax and no-network contract tests.
4. Every candidate belongs to the exact requested TMDB movie or TV episode.
5. Returned URL and headers pass host policy.
6. No invented quality, language or subtitle claims.
7. Cancellation and stale-session tests pass.
8. MPV opens the source with required headers.
9. First-frame startup and sustained playback pass on a real Android device.

A provider returning a URL is not evidence of successful playback.


## Manga and novel content-provider contract

Content providers are separate from stream providers. They do not replace or alter `getStreams`.

Each operation receives one object argument from `globalThis.__CALL_ARGS__`:

- `search({ query, page, mediaType, sourceId })` returns media records.
- `getPopular({ page, mediaType, sourceId })` and `getLatest({ page, mediaType, sourceId })` return catalogue sections.
- `getDetails({ id, title, year, mediaType, sourceId })` returns a media detail object; manga and novel results may include a `chapters` array.
- `getChapterPages({ chapterId, sourceId })` returns page URLs for a manga chapter.
- `getChapterContent({ chapterId, sourceId })` returns `{ title, content }` for a novel chapter.

A media result must include a stable source-local `id` and `title`. Detail objects must preserve the same source-local ID and source ID. Chapter IDs are opaque source-local identifiers; RAW does not rewrite them or assume they are sequential. Page and chapter content URLs are untrusted and remain subject to host policy. Do not return content for a different title or chapter.

Only declare operations implemented by the script in the provider manifest's `entrypoints` array. The manifest's global `getStreams` runtime contract remains mandatory for video providers and is unchanged.
