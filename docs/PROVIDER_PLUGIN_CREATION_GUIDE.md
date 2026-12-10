# RAW Provider Plugin Creation Guide

## Runtime

- Engine: QuickJS, ES2020-compatible.
- API version: 1.
- Video entrypoint: `getStreams`.
- Reader entrypoint: `dispatchReader`.
- Request context: `globalThis.__CALL_ARGS__`.

Do not assume Node.js APIs exist. Use only the host-provided QuickJS APIs and networking bridge. Providers must fail closed when input identity or a resource cannot be resolved.

## Movie and TV contract

```js
getStreams(tmdbId, mediaType, season, episode)
```

Identity is TMDB. The first argument must be the canonical TMDB ID for the selected movie or TV series. `mediaType` is `movie` or `tv`. For TV, preserve the requested season and episode exactly.

## Anime contract

```js
getStreams(anilistId, "anime", season, episode)
```

Identity is AniList, not TMDB. Every returned candidate must include the exact `anilistId` and `episodeNumber`. SUB/DUB are episode-scoped. Never infer DUB from a series-level locale flag or a previous episode's result.

## Manga/Manhwa and Novel reader contract

The additive reader entrypoint is:

```js
async function dispatchReader(action, payload) {
  switch (action) {
    case "search": return await search(payload.query);
    case "details": return await details(payload);
    case "chapterPages": return await chapterPages(payload);
    case "chapterContent": return await chapterContent(payload);
    default: throw new Error("Unsupported reader action");
  }
}
module.exports.dispatchReader = dispatchReader;
```

Supported actions:
- `search`: returns `[{id,title,coverUrl,description,mediaType}]`.
- `details`: returns `{id,title,description,coverUrl,mediaType,chapters}`, with chapters `[{id,title,number,thumbnail,releaseDate}]`.
- `chapterPages`: returns an array of HTTPS page-image URLs (or `[{url}]`).
- `chapterContent`: returns `{title,content}` for a novel text chapter.

Manga/Manhwa providers must implement `search`, `details`, and `chapterPages`. Novel providers must implement `search`, `details`, and `chapterContent`. Use stable IDs or self-contained HTTPS chapter URLs; do not rely on process-local maps to recover chapter IDs after a fresh QuickJS context.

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
5. Every anime candidate belongs to the exact requested AniList episode and mode.
6. Reader chapter IDs remain valid across fresh runtime instances.
7. Returned URLs and headers pass host policy.
8. No invented quality, language or subtitle claims.
9. Cancellation and stale-session tests pass.
10. MPV opens video sources with required headers; reader images/text load on device.

A provider returning a URL is not evidence of successful playback.
