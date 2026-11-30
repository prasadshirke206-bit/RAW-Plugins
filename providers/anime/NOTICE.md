# Anime provider attribution and license

The six provider implementations in this directory are adapted from Animadroid by borovas-dev.

- Upstream repository: https://github.com/borovas-dev/animadroid
- Upstream source commit: f741f97f714a30cd3f02a871f7ad7cc544a199ea
- Upstream license: GNU General Public License version 3 (GPL-3.0); the complete license text is included in this directory and at the repository root.

Animadroid itself credits:

- Tsugumik — project inspiration.
- ani-cli by pystardust and its developers — original tool/provider flow.
- ani-skip by synacktraa — opening/ending skip-data and logic.
- alt-ani-cli-win-shinden by Cybernetic-Ransomware — Shinden provider reference.

These are behavioral ports from Kotlin to RAW's QuickJS JavaScript API, not byte-for-byte translations. The ports preserve provider-specific routes, episode matching, request headers, language selection, mirror behavior, HLS/source resolution, subtitles, Shinden's two-step player protocol and five-second delay, and supported host extractors where the RAW host bridge exposes equivalent capabilities. RAW-specific AniList identity binding and candidate validation prevent cross-title and cross-episode streams.

Animadroid's interactive Cloudflare challenge screen is Android UI functionality, not provider-only logic. RAW's standalone QuickJS runtime does not expose an equivalent user-visible challenge flow. These providers detect challenge pages and fail closed; they do not automate CAPTCHA or bypass access controls. Skip intervals and player-only display metadata are not emitted when RAW's candidate/player contract cannot represent them accurately.

The anime provider files and derivative modifications are distributed under GPL-3.0. Preserve this notice, both license copies, and upstream attribution when redistributing them. Other repository components retain their own applicable notices and terms as described in the root THIRD_PARTY_NOTICES.md.
