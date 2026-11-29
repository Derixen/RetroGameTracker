import { getSeries } from "../api/series.js";
import { getGames } from "../api/games.js";
import { supabase } from "../supabase.js";
import { t } from "../i18n.js";

export async function initSeries() {
  const grid = document.getElementById("series-grid");
  const count = document.getElementById("series-count");
  const empty = document.getElementById("series-empty");
  const search = document.getElementById("series-search");
  if (!grid) return;

  try {
    const [items, games] = await Promise.all([getSeries(), getGames()]);
    let series = [...items].sort((a, b) => a.name.localeCompare(b.name));
    const iconUrls = new Map();
    const paths = [
      ...new Set(series.map((item) => item.image_path).filter(Boolean)),
    ];
    if (paths.length) {
      try {
        const { data, error } = await supabase.storage
          .from("series-icons")
          .createSignedUrls(paths, 3600);
        if (error) throw error;
        for (const entry of data ?? []) {
          if (entry.signedUrl && !entry.error) {
            iconUrls.set(entry.path, entry.signedUrl);
          }
        }
      } catch (error) {
        console.warn("Failed to load series icons:", error);
      }
    }

    const gameCounts = new Map();
    for (const game of games) {
      gameCounts.set(game.series_id, (gameCounts.get(game.series_id) ?? 0) + 1);
    }

    function render() {
      if (!grid.isConnected) return;

      const query = (search?.value ?? "").trim().toLowerCase();

      const filteredSeries = series.filter(
        (item) =>
          item.name.toLowerCase().includes(query) ||
          (item.description ?? "").toLowerCase().includes(query),
      );

      if (count) {
        count.textContent = `${filteredSeries.length} ${t("series.count_label")}`;
      }

      if (empty) empty.hidden = filteredSeries.length > 0;

      grid.replaceChildren();

      for (const item of filteredSeries) {
        const amount = gameCounts.get(item.id) ?? 0;
        const url = `#/admin/edit-series?id=${encodeURIComponent(item.id)}`;
        const card = document.createElement("article");
        card.className =
          "game-card cursor-pointer w-full flex flex-wrap sm:flex-nowrap items-center gap-4 p-5";
        card.addEventListener("click", (event) => {
          if (event.target.closest("a, button")) return;

          window.location.hash = url;
        });
        const thumbnail = document.createElement("a");
        thumbnail.href = url;
        thumbnail.setAttribute("aria-label", item.name);
        thumbnail.className =
          "flex h-24 w-24 sm:h-28 sm:w-28 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-400/30 text-cyan-500";
        thumbnail.innerHTML =
          '<i data-lucide="gamepad-2" class="w-10 h-10" aria-hidden="true"></i>';

        const iconUrl = iconUrls.get(item.image_path);
        if (iconUrl) {
          const image = document.createElement("img");
          image.alt = "";
          image.className = "h-full w-full object-contain";
          image.addEventListener(
            "error",
            () => {
              thumbnail.innerHTML =
                '<i data-lucide="gamepad-2" class="w-10 h-10" aria-hidden="true"></i>';
              if (thumbnail.isConnected) window.lucide?.createIcons();
            },
            { once: true },
          );
          thumbnail.replaceChildren(image);
          image.src = iconUrl;
        }

        const content = document.createElement("div");
        content.className = "flex-1 min-w-0 flex flex-col gap-2";
        const name = document.createElement("a");
        name.href = url;
        name.className = "table-name text-lg font-bold break-words";
        name.textContent = item.name;
        const description = document.createElement("p");
        description.className = "table-muted text-sm break-words";
        description.textContent =
          item.description || t("series.no_description");
        const gameCount = document.createElement("p");
        gameCount.className = "text-sm font-medium";
        gameCount.textContent = t(
          amount === 1 ? "series.game_count_one" : "series.game_count",
          { count: amount },
        );
        content.append(name, description, gameCount);

        card.append(thumbnail, content);
        grid.append(card);
      }
      window.lucide?.createIcons();
    }

    render();
    if (!grid.isConnected) return;
    const controller = new AbortController();
    const observer = new MutationObserver(() => {
      if (!grid.isConnected) {
        controller.abort();
        observer.disconnect();
      }
    });
    observer.observe(document.getElementById("page-content"), {
      childList: true,
    });
    document.addEventListener("languagechange", render, {
      signal: controller.signal,
    });
    search?.addEventListener("input", render, {
      signal: controller.signal,
    });
  } catch (error) {
    console.error("Failed to load game series:", error);
    if (grid.isConnected && empty) {
      empty.hidden = false;
      empty.textContent = "Failed to load game series.";
    }
  }
}
