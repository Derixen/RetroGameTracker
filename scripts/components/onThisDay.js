import { getOnThisDay, getHistoryDate, HISTORY_TIME_ZONE } from "../api/gamingHistory.js";
import { t, getLanguage } from "../i18n.js";

export async function initOnThisDay() {
  const dateHeading = document.getElementById("home-history-date");
  const list = document.getElementById("home-history-events");
  const empty = document.getElementById("home-history-empty");

  const today = new Date();

  dateHeading.textContent = new Intl.DateTimeFormat(getLanguage(), {
    month: "long",
    day: "numeric",
    timeZone: HISTORY_TIME_ZONE,
  }).format(today);

  list.replaceChildren();
  empty.hidden = true;

  try {
    const events = await getOnThisDay(today);

    if (!events.length) {
      empty.textContent = t("gaming_history.empty");
      empty.hidden = false;
      return;
    }

    for (const event of events) {
      list.append(createHistoryCard(event, today));
    }

    window.lucide?.createIcons();
  } catch (error) {
    console.error("Failed to load gaming history:", error);

    empty.textContent = t("gaming_history.error");
    empty.hidden = false;
  }
}

function createHistoryCard(event, today) {
  const year = Number(event.event_date.slice(0, 4));
  const anniversary = Number(getHistoryDate(today).slice(0, 4)) - year;

  const card = document.createElement("article");

  card.className =
    "flex items-start gap-4 rounded-xl border border-slate-600/30 p-4";

  card.innerHTML = `
    <img
      data-image
      class="h-28 w-20 shrink-0 rounded-lg object-cover"
      loading="lazy"
      hidden
    />

    <div class="min-w-0 flex-1">
      <div class="mb-2 flex flex-wrap items-center gap-2">
        <span
          class="rounded-full border border-pink-200 bg-pink-100 px-3 py-1 text-xs font-medium text-pink-700 dark:border-pink-800 dark:bg-pink-900/40 dark:text-pink-300"
          data-year
        ></span>

        <span class="text-xs text-slate-400" data-type></span>
      </div>

      <h3 class="text-lg font-bold" data-title></h3>

      <p class="mt-1 text-sm text-slate-400" data-platform></p>

      <p class="mt-3 text-sm" data-description></p>

      <div class="mt-4 flex flex-wrap items-center justify-between gap-3">
        <span class="text-xs text-slate-400" data-anniversary></span>

        <a
          target="_blank"
          rel="noopener noreferrer"
          class="btn-secondary px-3 py-1.5 text-xs"
          data-source
          hidden
        ></a>
      </div>
    </div>
  `;

  card.querySelector("[data-year]").textContent = year;

  card.querySelector("[data-type]").textContent = t(
    `gaming_history.${event.event_type}`,
  );

  card.querySelector("[data-title]").textContent = event.title;

  card.querySelector("[data-platform]").textContent = [
    event.platform,
    event.region,
  ]
    .filter(Boolean)
    .join(" · ");

  card.querySelector("[data-description]").textContent =
    event.descriptions?.[getLanguage()] || event.descriptions?.en || "";

  card.querySelector("[data-anniversary]").textContent = t(
    "gaming_history.years_ago",
    { years: anniversary },
  );

  const image = card.querySelector("[data-image]");
  const imageUrl = getSafeUrl(event.image_url);

  if (imageUrl) {
    image.src = imageUrl;
    image.alt = event.title;
    image.hidden = false;

    image.addEventListener("error", () => {
      image.hidden = true;
    });
  }

  const source = card.querySelector("[data-source]");
  const sourceUrl = getSafeUrl(event.source_url);

  if (sourceUrl) {
    source.href = sourceUrl;
    source.textContent = t("gaming_history.source");
    source.hidden = false;
  }

  return card;
}

function getSafeUrl(value) {
  if (!value) return null;

  try {
    const url = new URL(value);

    return url.protocol === "https:" ? url.href : null;
  } catch {
    return null;
  }
}
