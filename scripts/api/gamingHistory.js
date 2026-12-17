const HISTORY_FEED_URL =
  "https://raw.githubusercontent.com/Derixen/RetroGameTracker/refs/heads/automation/gaming-history/data/gaming-history/today.json";

export const HISTORY_TIME_ZONE = "Europe/Budapest";

export function getHistoryDate(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: HISTORY_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);

  const getPart = (type) => parts.find((part) => part.type === type).value;
  return `${getPart("year")}-${getPart("month")}-${getPart("day")}`;
}

function isValidEvent(event, date) {
  if (
    !event ||
    typeof event.event_date !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(event.event_date) ||
    event.event_date.slice(5) !== date.slice(5) ||
    event.event_date >= date ||
    !["game_release", "console_release"].includes(event.event_type) ||
    !["title", "platform", "region"].every(
      (key) => typeof event[key] === "string" && event[key].trim(),
    ) ||
    !["en", "hu", "de", "el"].every(
      (lang) =>
        typeof event.descriptions?.[lang] === "string" &&
        event.descriptions[lang].trim(),
    )
  ) {
    return false;
  }

  try {
    const originalDate = new Date(`${event.event_date}T00:00:00Z`);
    return (
      originalDate.toISOString().slice(0, 10) === event.event_date &&
      new URL(event.source_url).protocol === "https:"
    );
  } catch {
    return false;
  }
}

export async function getOnThisDay(date = new Date()) {
  const expectedDate = getHistoryDate(date);
  const url = new URL(HISTORY_FEED_URL);

  // Refresh the public feed without waiting for an old browser cache entry.
  url.searchParams.set("v", `${expectedDate}-${Math.floor(Date.now() / 300000)}`);

  const response = await fetch(url, { cache: "no-store" });
  if (!response.ok) {
    throw new Error(`Gaming history feed returned HTTP ${response.status}.`);
  }

  const feed = await response.json();

  if (!feed || typeof feed.date !== "string" || !Array.isArray(feed.events)) {
    throw new Error("Invalid gaming history feed.");
  }

  // Never show yesterday's events while the scheduled task is still running.
  if (feed.date !== expectedDate) return [];

  if (
    feed.events.length !== 2 ||
    !feed.events.every((event) => isValidEvent(event, expectedDate))
  ) {
    throw new Error("Invalid gaming history events.");
  }

  return [...feed.events].sort((a, b) =>
    a.event_date.localeCompare(b.event_date),
  );
}
