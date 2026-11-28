import { getSeries } from "../api/series.js";
import { getGames } from "../api/games.js";
import { t } from "../i18n.js";
import { initTableSort } from "../components/tableSort.js";

export async function initSeries() {
  const grid = document.getElementById("series-grid");
  const count = document.getElementById("series-count");
  const empty = document.getElementById("series-empty");

  if (!grid) return;

  try {
    const [series, games] = await Promise.all([getSeries(), getGames()]);

    function render() {
      initTableSort(grid.closest("table"));
      if (!grid.isConnected) return;

      if (count) {
        count.textContent = `${series.length} ${t("series.count_label")}`;
      }

      if (empty) {
        empty.hidden = series.length > 0;
      }

      grid.closest(".table-container").hidden = series.length === 0;

      grid.replaceChildren();

      for (const item of series) {
        const amount = games.filter(
          (game) => game.series_id === item.id,
        ).length;

        const url = `#/games?series=${item.id}`;

        // Table row
        const row = document.createElement("tr");
        row.className = "clickable";

        // Name
        const name = document.createElement("td");
        const link = document.createElement("a");

        link.className = "table-name";
        link.href = url;
        link.textContent = item.name;

        name.append(link);

        // Description
        const description = document.createElement("td");
        description.className = "table-muted";
        description.textContent =
          item.description || t("series.no_description");

        // Game count
        const gameCount = document.createElement("td");
        gameCount.textContent = t(
          amount === 1 ? "series.game_count_one" : "series.game_count",
          { count: amount },
        );

        gameCount.dataset.sortValue = amount;

        // Navigation
        row.addEventListener("click", (event) => {
          if (event.target.closest("a, button")) return;

          window.location.hash = url;
        });

        row.append(name, description, gameCount);
        grid.append(row);
      }
    }

    render();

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
  } catch (error) {
    console.error("Failed to load game series:", error);
  }
}
