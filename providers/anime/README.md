# Animadroid-derived anime providers

These six provider adapters are behavioral ports of the Kotlin providers in borovas-dev/animadroid, upstream commit f741f97f714a30cd3f02a871f7ad7cc544a199ea. They are distributed under GPL-3.0. See LICENSE and NOTICE.md.

| Provider ID | Provider workflow |
|---|---|
| hianime | Search, detail and episode list, sub/dub server selection, Zoko config decoding, HLS and subtitle extraction |
| kickassanime | POST/JSON search, locale-specific paginated episodes, cat-player source, HLS audio renditions and WebVTT |
| animeparadise | Search/detail/episode API, stream-token resolution, HLS parsing and VTT subtitles |
| shinden | Series/title lookup, episode pagination, player-load then five-second wait then player-show, Polish language ranking, Sibnet/JWPlayer/CDA/VK/Vidara/YourUpload extractors |
| anilibria | Official release API, exact episode ordinal, observed HLS qualities; Russian sub-only |
| animefire | v3 API, season-aware episode numbering, legendado/dublado selection and HLS; upstream beta status retained |

Each script exposes RAW's AniList contract getStreams(anilistId, "anime", season, episode), verifies the canonical AniList ID and requested episode, and returns the canonical RAW candidate shape. These are behavioral ports, not byte-for-byte Kotlin translations; provider routes, headers, parsing and extraction are retained where the RAW host bridge provides equivalent capabilities.

Compatibility boundary: Animadroid's interactive Cloudflare challenge screen is Android UI functionality. RAW's standalone QuickJS provider cannot display that screen. Challenge pages are detected and rejected safely; no CAPTCHA or access-control bypass is attempted. Skip/sprite/UI metadata is not fabricated where RAW's candidate and player contract cannot represent it faithfully.
