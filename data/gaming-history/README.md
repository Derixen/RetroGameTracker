# RetroTrack: On This Day

The public website reads `data/gaming-history/today.json` directly from this branch. No Supabase database or GitHub Actions import is necessary.

The scheduled research task replaces the contents of the same UTF-8 JSON file in a single GitHub commit. It never deletes the file before writing. Git history retains previous versions.

## JSON contract

The root object has two keys:
- `date`: today's local calendar date in Europe/Budapest, YYYY-MM-DD.
- `events`: an array containing exactly two distinct historical events.

Each event has these fields:
- `event_date`: original release date in YYYY-MM-DD format; month and day must match the root date.
- `event_type`: either `game_release` or `console_release`.
- `title`: official or commonly recognized name.
- `platform`: specific platform or console name.
- `region`: region of this release.
- `descriptions`: an object with four nonempty keys, `en`, `hu`, `de`, `el`, each containing a concise original description in that language.
- `source_url`: HTTPS link to a source that supports the exact date, platform and region.

Use independently researched, verifiable dates and original descriptions. Do not copy source prose, guess missing dates, include images, or insert HTML. Never store credentials, user data, unpublished material, database commands, or executable code here.

If the current file already contains today's date and two valid events, leave it unchanged. If two events cannot be sufficiently verified, leave the previous file intact and report failure. The website must compare the feed date with the current Budapest calendar date and not show stale data.

This branch is reserved for public data. It is not a deployment branch, and the agent must never modify application code or the default branch.
