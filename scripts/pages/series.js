import { getSeries } from "../api/series.js";
import { getGames } from "../api/games.js";
import { supabase } from "../supabase.js";
import { confirmDialog } from "../components/confirmDialog.js";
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
    const paths = [...new Set(series.map(item => item.image_path).filter(Boolean))];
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
    const deleting = new Set();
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
        const url = `#/games?series=${encodeURIComponent(item.id)}`;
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
          image.addEventListener("error", () => {
            thumbnail.innerHTML =
              '<i data-lucide="gamepad-2" class="w-10 h-10" aria-hidden="true"></i>';
            if (thumbnail.isConnected) window.lucide?.createIcons();
          }, { once: true });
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

        const actions = document.createElement("div");
        actions.className =
          "flex w-full sm:w-auto shrink-0 items-center justify-end gap-2 cursor-default";
        const editButton = document.createElement("button");
        editButton.type = "button";
        editButton.className = "btn-table-edit";
        editButton.textContent = t("common.edit");
        editButton.addEventListener("click", () => {
          window.location.hash = `#/admin/edit-series?id=${encodeURIComponent(item.id)}`;
        });
        const deleteButton = document.createElement("button");
        deleteButton.type = "button";
        deleteButton.className = "btn-table-delete";
        deleteButton.textContent = t("common.delete");

        deleteButton.addEventListener("click", async () => {
          if (deleting.has(item.id)) return;
          deleting.add(item.id);
          deleteButton.disabled = true;

          try {
            const { count, error: countError } = await supabase
              .from("games")
              .select("id", { count: "exact", head: true })
              .eq("series_id", item.id);

            if (countError) throw countError;

            if (count > 0) {
              await confirmDialog({
                title: t("admin_series.cannot_delete_title"),
                message: t("admin_series.cannot_delete_message", {
                  name: item.name,
                  count,
                }),
                alertOnly: true,
              });
              return;
            }

            const confirmed = await confirmDialog({
              title: t("admin_series.delete_title"),
              message: t("admin_series.delete_message", {
                name: item.name,
              }),
              confirmText: t("admin_series.delete_confirm"),
            });
            if (!confirmed) return;

            deleteButton.textContent = t("common.deleting");

            const { data, error } = await supabase
              .from("series")
              .delete()
              .eq("id", item.id)
              .select("id, image_path");

            if (error) throw error;

            if (data.length !== 1) {
              throw new Error(
                "Series was not deleted. Check your permissions.",
              );
            }

            const deletedPath = data[0].image_path;
            if (deletedPath) {
              try {
                const { error: cleanupError } = await supabase.storage
                  .from("series-icons")
                  .remove([deletedPath]);
                if (cleanupError) throw cleanupError;
                iconUrls.delete(deletedPath);
              } catch (cleanupError) {
                console.warn("Series icon cleanup failed:", cleanupError);
              }
            }

            series = series.filter((entry) => entry.id !== item.id);
            render();
          } catch (error) {
            console.error("Failed to delete series:", error);

            await confirmDialog({
              title: t("admin_series.delete_failed_title"),
              message: error.message,
              alertOnly: true,
            });
          } finally {
            deleting.delete(item.id);
            deleteButton.disabled = false;
            if (grid.isConnected) render();
            deleteButton.textContent = t("common.delete");
          }
        });

        deleteButton.disabled = deleting.has(item.id);
        actions.append(editButton, deleteButton);
        card.append(thumbnail, content, actions);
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
