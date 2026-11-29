import { supabase } from "../supabase.js";
import { confirmDialog } from "../components/confirmDialog.js";
import { t } from "../i18n.js";
import {
  showLoadingOverlay,
  hideLoadingOverlay,
} from "../components/loadingOverlay.js";

export async function initAdminAddSeries(params = new URLSearchParams()) {
  const form = document.getElementById("add-series-form");
  const saveButton = document.getElementById("save-series");
  const deleteButton = document.getElementById("delete-series");
  const errorMessage = document.getElementById("series-error");

  const seriesId = params.get("id");
  const isEditing = seriesId !== null;

  const heading = document.querySelector(".page-heading h1");
  const gamesSection = document.getElementById("series-games-section");
  const gamesList = document.getElementById("series-games-list");
  const gamesCount = document.getElementById("series-games-count");

  let gameCount = 0;
  let isSaving = false;
  const imageInput = document.getElementById("series-image");
  const imagePreview = document.getElementById("series-image-preview");
  const imagePlaceholder = document.getElementById("series-image-placeholder");
  const imageRemove = document.getElementById("series-image-remove");
  const bucket = supabase.storage.from("series-icons");
  const extensions = {
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
  };
  let oldImagePath = null;
  let oldImageUrl = null;
  let previewUrl = null;
  let removeImage = false;

  function validateImage(file) {
    if (!Object.hasOwn(extensions, file.type)) {
      throw new Error("Please select a JPG, PNG or WebP image.");
    }
    if (file.size > 5 * 1024 * 1024) {
      throw new Error("The image must be smaller than 5 MB.");
    }
  }

  function clearPreviewUrl() {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl = null;
  }

  function showImage(url) {
    imagePreview.hidden = !url;
    imagePlaceholder.hidden = Boolean(url);
    imageRemove.hidden = !url && (!oldImagePath || removeImage);
    if (url) imagePreview.src = url;
    else imagePreview.removeAttribute("src");
  }

  imageInput.addEventListener("change", () => {
    clearPreviewUrl();
    const file = imageInput.files[0];
    errorMessage.hidden = true;
    if (file) {
      try {
        validateImage(file);
        previewUrl = URL.createObjectURL(file);
        removeImage = false;
      } catch (error) {
        imageInput.value = "";
        errorMessage.textContent = error.message;
        errorMessage.hidden = false;
      }
    }
    showImage(previewUrl || (removeImage ? null : oldImageUrl));
  });

  imageRemove.addEventListener("click", () => {
    removeImage = true;
    imageInput.value = "";
    clearPreviewUrl();
    showImage(null);
  });

  async function deleteImage(path) {
    if (!path) return;
    const { error } = await bucket.remove([path]);
    if (error) throw error;
  }
  async function deleteSeries() {
    if (!isEditing || isSaving) return;

    isSaving = true;
    deleteButton.disabled = true;
    saveButton.disabled = true;
    imageInput.disabled = true;
    imageRemove.disabled = true;

    try {
      const { count, error: countError } = await supabase
        .from("games")
        .select("id", { count: "exact", head: true })
        .eq("series_id", seriesId);

      if (countError) throw countError;

      const name = document.getElementById("series-name").value.trim();

      if (count > 0) {
        await confirmDialog({
          title: t("admin_series.cannot_delete_title"),
          message: t("admin_series.cannot_delete_message", {
            name,
            count,
          }),
          alertOnly: true,
        });

        return;
      }

      const confirmed = await confirmDialog({
        title: t("admin_series.delete_title"),
        message: t("admin_series.delete_message", { name }),
        confirmText: t("admin_series.delete_confirm"),
      });

      if (!confirmed) return;

      deleteButton.textContent = t("common.deleting");

      const { data, error } = await supabase
        .from("series")
        .delete()
        .eq("id", seriesId)
        .select("id, image_path");

      if (error) throw error;

      if (data?.length !== 1) {
        throw new Error("Series was not deleted. Check your permissions.");
      }

      try {
        await deleteImage(data[0].image_path);
      } catch (cleanupError) {
        console.warn("Series icon cleanup failed:", cleanupError);
      }

      clearPreviewUrl();

      window.location.hash = "#/series";
    } catch (error) {
      console.error("Failed to delete series:", error);

      await confirmDialog({
        title: t("admin_series.delete_failed_title"),
        message: error.message,
        alertOnly: true,
      });
    } finally {
      isSaving = false;
      deleteButton.disabled = false;
      saveButton.disabled = false;
      imageInput.disabled = false;
      imageRemove.disabled = false;
      deleteButton.textContent = t("admin_series.delete_confirm");
    }
  }
  function updateHeading() {
    if (isEditing) {
      heading.dataset.i18n = "admin_add_series.edit_title";
      heading.textContent = t("admin_add_series.edit_title");

      saveButton.dataset.i18n = "admin_add_series.update_series";
      saveButton.textContent = t("admin_add_series.update_series");
    }
  }

  function updateGameCount() {
    gamesCount.textContent = t("admin_add_series.games_count", {
      count: gameCount,
    });
  }

  function showEmptyMessage() {
    gamesList.replaceChildren();

    const emptyMessage = document.createElement("p");
    emptyMessage.className = "py-4 text-sm text-slate-600 dark:text-slate-400";
    emptyMessage.textContent = t("admin_add_series.no_games");
    emptyMessage.dataset.seriesEmpty = "true";

    gamesList.append(emptyMessage);
  }

  function refreshTranslations() {
    if (!form.isConnected) return;

    updateHeading();

    if (!isSaving) {
      saveButton.textContent = t(
        isEditing
          ? "admin_add_series.update_series"
          : "admin_add_series.save_series",
      );
    }

    if (isEditing) {
      updateGameCount();

      const emptyMessage = gamesList.querySelector("[data-series-empty]");
      if (emptyMessage) {
        emptyMessage.textContent = t("admin_add_series.no_games");
      }

      gamesList.querySelectorAll("[data-series-remove]").forEach((button) => {
        button.textContent = t("admin_add_series.remove");
      });
    }
  }

  async function loadSeriesGames() {
    const { data: games, error: gamesError } = await supabase
      .from("games")
      .select("id, title, release_year, cover_url")
      .eq("series_id", seriesId)
      .order("title");

    if (gamesError) throw gamesError;

    gameCount = games.length;
    updateGameCount();


    gamesList.replaceChildren();

    if (games.length === 0) {
      showEmptyMessage();
    }

    for (const game of games) {
      const row = document.createElement("div");
      row.className = "game-card cursor-pointer flex items-center gap-4 p-3";
      row.addEventListener("click", (event) => {
        if (event.target.closest("button")) return;

        sessionStorage.setItem("gameDetailsReturnUrl", window.location.hash);

        window.location.hash = `#/game?id=${encodeURIComponent(game.id)}`;
      });
      if (game.cover_url) {
        const cover = document.createElement("img");
        cover.src = game.cover_url;
        cover.alt = "";
        cover.className = "h-16 w-12 shrink-0 rounded object-cover";
        row.append(cover);
      }

      const details = document.createElement("div");
      details.className = "min-w-0 flex-1";

      const title = document.createElement("p");
      title.className = "truncate font-semibold";
      title.textContent = game.title;

      const year = document.createElement("p");
      year.className = "table-muted text-xs";
      year.textContent = game.release_year ?? "";

      details.append(title, year);
      row.append(details);

      const removeButton = document.createElement("button");
      removeButton.type = "button";
      removeButton.dataset.seriesRemove = "true";
      removeButton.textContent = t("admin_add_series.remove");
      removeButton.className = "btn-table-delete";

      removeButton.addEventListener("click", async () => {
        const confirmed = await confirmDialog({
          title: t("admin_add_series.remove_title"),
          message: t("admin_add_series.remove_message", {
            name: game.title,
          }),
          confirmText: t("admin_add_series.remove"),
        });

        if (!confirmed) return;

        if (isSaving) return;
        isSaving = true;
        removeButton.disabled = true;
        showLoadingOverlay();
        let failure = null;

        try {
          const { data, error } = await supabase
            .from("games")
            .update({ series_id: null })
            .eq("id", game.id)
            .eq("series_id", seriesId)
            .select("id");

          if (error || !data?.length) {
            throw new Error(error?.message ?? t("admin_add_series.check_permissions"));
          }

          row.remove();
          gameCount--;
          updateGameCount();
          if (gameCount === 0) showEmptyMessage();
        } catch (error) {
          failure = error;
        } finally {
          hideLoadingOverlay();
          isSaving = false;
          removeButton.disabled = false;
        }

        if (failure) {
          await confirmDialog({
            title: t("admin_add_series.remove_failed_title"),
            message: failure.message,
            alertOnly: true,
          });
        }
      });

      row.append(removeButton);
      gamesList.append(row);
    }

    gamesSection.hidden = false;
  }

  if (isEditing) {
    updateHeading();

    try {
      const { data: series, error } = await supabase
        .from("series")
        .select("*")
        .eq("id", seriesId)
        .single();

      if (error) throw error;

      document.getElementById("series-name").value = series.name;
      document.getElementById("series-description").value =
        series.description ?? "";

      oldImagePath = series.image_path ?? null;
      if (oldImagePath) {
        const { data, error: imageError } = await bucket.createSignedUrl(
          oldImagePath,
          3600,
        );
        if (imageError) console.warn("Series icon preview failed:", imageError);
        else oldImageUrl = data.signedUrl;
        showImage(oldImageUrl);
      }

      deleteButton.hidden = false;
      deleteButton.textContent = t("admin_series.delete_confirm");
      deleteButton.addEventListener("click", deleteSeries);

      await loadSeriesGames();
    } catch (error) {
      console.error("Failed to load series:", error);
      errorMessage.textContent = error.message;
      errorMessage.hidden = false;
      saveButton.disabled = true;
      return;
    }
  }

  if (isEditing) {
    const searchInput = document.getElementById("series-game-search");
    const searchResults = document.getElementById("series-game-results");
    const addButton = document.getElementById("series-add-game");

    let availableGames = [];
    let selectedGame = null;

    async function loadAvailableGames() {
      const { data, error } = await supabase
        .from("games")
        .select("id, title, release_year, platforms(name)")
        .is("series_id", null)
        .order("title")
        .order("id");

      if (error) {
        await confirmDialog({
          title: t("admin_add_series.search_failed_title"),
          message: error.message,
          alertOnly: true,
        });
        return;
      }

      availableGames = data ?? [];
    }

    function getGameLabel(game) {
      return [game.title, game.platforms?.name, game.release_year]
        .filter(Boolean)
        .join(" — ");
    }

    function renderDropdown() {
      const query = searchInput.value.trim().toLowerCase();

      const filtered = availableGames.filter((game) =>
        getGameLabel(game).toLowerCase().includes(query),
      );

      searchResults.replaceChildren();
      searchResults.hidden = false;

      if (!filtered.length) {
        const message = document.createElement("p");
        message.className = "table-muted p-3 text-sm";
        message.textContent = t("admin_add_series.no_search_results");
        searchResults.append(message);
        return;
      }

      for (const game of filtered) {
        const button = document.createElement("button");

        button.type = "button";
        button.className =
          "block w-full cursor-pointer rounded-md px-3 py-2 text-left text-sm transition hover:bg-cyan-500/10";

        button.textContent = getGameLabel(game);

        button.addEventListener("click", () => {
          selectedGame = game;
          searchInput.value = getGameLabel(game);
          searchResults.hidden = true;
          addButton.disabled = false;
        });

        searchResults.append(button);
      }
    }

    searchInput.addEventListener("focus", async () => {
      await loadAvailableGames();

      if (document.activeElement === searchInput) {
        renderDropdown();
      }
    });

    searchInput.addEventListener("input", () => {
      selectedGame = null;
      addButton.disabled = true;
      renderDropdown();
    });

    searchInput.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        searchResults.hidden = true;
      }
    });

    searchInput.parentElement.addEventListener("focusout", (event) => {
      if (!searchInput.parentElement.contains(event.relatedTarget)) {
        searchResults.hidden = true;
      }
    });

    addButton.addEventListener("click", async () => {
      if (!selectedGame || isSaving) return;

      isSaving = true;
      addButton.disabled = true;
      searchInput.disabled = true;
      searchResults.hidden = true;
      showLoadingOverlay();
      let failure = null;
      let assigned = false;

      try {
        const { data, error } = await supabase
          .from("games")
          .update({ series_id: Number(seriesId) })
          .eq("id", selectedGame.id)
          .is("series_id", null)
          .select("id");

        if (error || !data?.length) {
          throw new Error(error?.message ?? t("admin_add_series.check_permissions"));
        }

        assigned = true;
        availableGames = availableGames.filter((game) => game.id !== selectedGame.id);
        selectedGame = null;
        searchInput.value = "";
        await loadSeriesGames();
      } catch (error) {
        failure = error;
      } finally {
        hideLoadingOverlay();
        isSaving = false;
        searchInput.disabled = false;
        addButton.disabled = !selectedGame;
      }

      if (failure) {
        await confirmDialog({
          title: assigned ? t("admin_add_series.search_failed_title") : t("admin_add_series.add_failed_title"),
          message: failure.message,
          alertOnly: true,
        });
      }
    });
  }

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (isSaving) return;

    errorMessage.hidden = true;
    saveButton.disabled = true;
    isSaving = true;
    imageInput.disabled = true;
    imageRemove.disabled = true;
    deleteButton.disabled = true;
    saveButton.textContent = t("admin_add_series.saving");

    const name = document.getElementById("series-name").value.trim();
    const description = document
      .getElementById("series-description")
      .value.trim();

    let uploadedPath = null;
    let saved = false;
    try {
      if (!name) {
        throw new Error(t("admin_add_series.name_required"));
      }

      const seriesData = {
        name,
        description: description || null,
      };

      const file = imageInput.files[0];
      seriesData.image_path = removeImage ? null : oldImagePath;
      if (file) {
        validateImage(file);
        const {
          data: { user },
          error: authError,
        } = await supabase.auth.getUser();
        if (authError || !user)
          throw new Error("You must be signed in to upload an icon.");
        const path = `${user.id}/${crypto.randomUUID()}.${extensions[file.type]}`;
        const { error: uploadError } = await bucket.upload(path, file, {
          contentType: file.type,
          upsert: false,
        });
        if (uploadError) throw uploadError;
        uploadedPath = path;
        seriesData.image_path = path;
      }

      let result;

      if (isEditing) {
        result = await supabase
          .from("series")
          .update(seriesData)
          .eq("id", seriesId)
          .select("id")
          .single();
      } else {
        result = await supabase
          .from("series")
          .insert(seriesData)
          .select("id")
          .single();
      }

      if (result.error) throw result.error;
      saved = true;
      if (oldImagePath && oldImagePath !== seriesData.image_path) {
        try {
          await deleteImage(oldImagePath);
        } catch (cleanupError) {
          console.warn("Old series icon cleanup failed:", cleanupError);
        }
      }
      clearPreviewUrl();

      window.location.hash = isEditing
        ? "#/series"
        : `#/admin/edit-series?id=${result.data.id}`;
    } catch (error) {
      if (uploadedPath && !saved) {
        try {
          await deleteImage(uploadedPath);
        } catch (cleanupError) {
          console.warn("New series icon cleanup failed:", cleanupError);
        }
      }
      console.error("Failed to save series:", error);
      errorMessage.textContent = error.message;
      errorMessage.hidden = false;
    } finally {
      isSaving = false;
      imageInput.disabled = false;
      imageRemove.disabled = false;
      deleteButton.disabled = false;
      saveButton.disabled = false;
      refreshTranslations();
    }
  });

  const controller = new AbortController();

  document.addEventListener("languagechange", refreshTranslations, {
    signal: controller.signal,
  });

  const pageContent = document.getElementById("page-content");

  if (pageContent) {
    const observer = new MutationObserver(() => {
      if (!form.isConnected) {
        clearPreviewUrl();
        controller.abort();
        observer.disconnect();
      }
    });

    observer.observe(pageContent, { childList: true });
  }
}
