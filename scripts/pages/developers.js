import { getGames } from "../api/games.js";
import { t } from "../i18n.js";
import { initTableSort } from "../components/tableSort.js";

export async function initDevelopers() {
  const grid = document.getElementById("developer-grid");
  const count = document.getElementById("developer-count");
  const empty = document.getElementById("developer-empty");

  if (!grid) return;

  try {
    const games = await getGames();

    // Count games for each developer
    const developerCounts = new Map();

    for (const game of games) {
      const developer = game.developer?.trim();

      if (!developer) continue;

      developerCounts.set(developer, (developerCounts.get(developer) || 0) + 1);
    }

    // Sort developers alphabetically
    const developers = [...developerCounts.entries()].sort((a, b) =>
      a[0].localeCompare(b[0]),
    );

    function render() {
      if (!grid.isConnected) return;

      if (count) {
        count.textContent = `${developers.length} ${t("developers.count_label")}`;
      }

      if (empty) {
        empty.hidden = developers.length > 0;
      }

      grid.replaceChildren();

      for (const [developer, amount] of developers) {
        const row = document.createElement("tr");

        // Developer name
        const name = document.createElement("td");

        const link = document.createElement("a");
        link.className = "table-name";
        link.href = `#/games?developer=${encodeURIComponent(developer)}`;
        link.textContent = developer;

        name.append(link);

        // Game count
        const gameCount = document.createElement("td");
        gameCount.dataset.sortValue = amount;

        gameCount.textContent = t(
          amount === 1 ? "developers.game_count_one" : "developers.game_count",
          { count: amount },
        );

        row.append(name, gameCount);
        grid.append(row);
      }
    }

    render();

    // Initialize reusable table sorting
    initTableSort(grid.closest("table"));

    const controller = new AbortController();

    document.addEventListener("languagechange", render, {
      signal: controller.signal,
    });

    const pageContent = document.getElementById("page-content");

    if (pageContent) {
      const observer = new MutationObserver(() => {
        if (!grid.isConnected) {
          controller.abort();
          observer.disconnect();
        }
      });

      observer.observe(pageContent, { childList: true });
    }
  } catch (error) {
    console.error("Failed to load developers:", error);
  }
}
