RAW Plugins — Anime catalogue contract proposal

Purpose
-------
Expose honest per-lane episode availability to RAW discovery/search without conflating
catalogue counts with proof of playback. Existing getStreams remains unchanged.

Proposed additive contract
--------------------------
A separate exported function:
  getAnimeCatalogue(anilistId, extraArgs)

Request context:
  globalThis.__CALL_ARGS__ with:
    anilistId: canonical positive AniList ID
    title/titleEnglish/titleRomaji/titleNative/synonyms: identity aliases
    catalogueMode: "counts" | "episodes" (default "counts")

Response JSON schema is in anime-catalogue.schema.json.

Semantics:
- subEpisodes/dubEpisodes are exact counts from upstream lane-specific catalogue data. A null count with availabilityKnown=false means unknown/unavailable; a count of zero with availabilityKnown=true means the provider confirmed there are no episodes for that lane.
- episodesByMode contains exact lane-specific episode IDs only when catalogueMode="episodes".
- A provider can return one lane with an empty list and the other with episodes; that is a valid outcome.
- No prefix assumption: episode 1..N must never be inferred from a count.
- No inferred dub from an audio track label alone. Provider catalogue is discovery metadata; RAW playback still uses its existing HLS/MPV verification.
- IDs must be host-validated against canonical AniList identity; provider mappings must be unique or fail closed.
- Provider functions are optional; older plugins without getAnimeCatalogue remain playback-compatible and are marked "availability unknown", not "no dub".
- Counts from multiple providers are not added. RAW should use provider priority + freshness and only use cross-provider union when exact canonical episode identities can be safely deduplicated.

Current repository observations
-------------------------------
- HiAnime search parser already extracts .tick-sub and .tick-dub counts into search rows.
- HiAnime's episode-list endpoint returns a common base episode index; stream servers are separately filtered by data-type= sub/dub per exact episode.
- KickAssAnime's search API already returns locale data, and its episode endpoint accepts lang=... and returns pagination for each language.
- AnimeParadise is explicitly SUB-only; AniOnsen, AniLibria, AnimeFire and Shinden are not declared as RAW Japanese SUB/English DUB providers in this manifest.
- Animenosub supports both lanes but its current function is a stream resolver, not a catalogue API.

Recommended initial implementation
----------------------------------
1. Add optional getAnimeCatalogue to the anime provider contract. Do not change getStreams.
2. HiAnime: get counts directly from .tick-sub/.tick-dub on search results. When opening details, re-use canonical anime slug to return lane counts. If provider data only gives aggregate counts, return counts only; do not pretend these are episode IDs. The optional provider response includes availabilityKnown per lane and uses null for unknown counts.
3. KickAssAnime: query /api/show/{slug}/episodes with lang=SUB and lang=DUB independently, paginate both, deduplicate by exact slug, and return counts plus exact per-lane episode rows. If a locale request errors, mark that lane unknown, not zero.
4. Animenosub: add catalogue extraction only after upstream page/index exposes distinct language-labelled episode inventory. Until then, capability may be supported for playback but catalogue availability remains unknown.
5. Keep all providers' catalogue errors isolated; one provider failure must not erase another provider's results.
6. Add fixture tests for titles with gaps in DUB (e.g. episode 1, 3, 8 only), unknown lane vs verified empty lane, pagination, duplicate IDs, and canonical identity mismatch.

Open decisions for implementation:
- Whether RAW wants first-page search badges only (counts often already on the result) or details-screen full lane catalogues.
- How QuickJS host exposes optional method dispatch and validates the returned AniList ID.
