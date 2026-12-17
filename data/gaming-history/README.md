# RetroTrack: On This Day data feed

This branch is reserved for public historical gaming data. It is not a deployment branch.

The scheduled research task creates one UTF-8 JSON file per calendar day:
`data/gaming-history/MM-DD.json` (for example, `data/gaming-history/12-18.json`).

Each file is a JSON array containing exactly two distinct events. Each object has these fields:

- `event_date`: original release date in YYYY-MM-DD format (month and day must match the filename; do not use today's year unless it really is the release year).
- `event_type`: either `game_release` or `console_release`.
- `title`: official or commonly recognized name.
- `platform`: specific platform or console name.
- `region`: region of this release.
- `descriptions`: an object with four nonempty keys, `en`, `hu`, `de`, `el`, each containing a concise original description in that language.
- `source_url`: HTTPS link to a source that supports the exact date, platform and region.

Use independently researched, verifiable dates and original descriptions. Do not copy source prose, guess missing dates, include images, or insert HTML. Never store credentials, user data, unpublished material, database commands, or executable code here.

If the date file already exists, do not overwrite it. If two events cannot be sufficiently verified, leave the file absent and report the failure for review. The import process will validate and deduplicate data before publishing. Until that process is installed and tested, these files do not affect the database or live website.
