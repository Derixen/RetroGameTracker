import { getGames } from "../api/games.js";
import { createGameCard } from "../components/gameCard.js";
import { supabase } from "../supabase.js";
import { t } from "../i18n.js";

export async function initGames(params = new URLSearchParams()) {
  const controller = new AbortController();
  const signal = controller.signal;
  let games = [];
  let currentPage = 1;
  let pageSize = 24;
  let totalPages = 1;
  const requestedFilter = params.get("filter");

  const validFilters = [
    "all",
    "completed",
    "in_progress",
    "not_played",
    "favorites",
  ];

  let currentFilter = validFilters.includes(requestedFilter)
    ? requestedFilter
    : "all";
  const selectedPlatform = params.get("platform");
  const selectedSeries = params.get("series");
  const selectedDeveloper = params.get("developer");
  const selectedGenre = params.get("genre");

  const facets = {
    platform: selectedPlatform || "",
    series: selectedSeries || "",
    developer: selectedDeveloper || "",
    genre: selectedGenre || "",
  };
  const facetInputs = Object.fromEntries(
    Object.keys(facets).map((key) => [
      key,
      document.getElementById(`game-filter-${key}`),
    ]),
  );
  const values = (value) =>
    (Array.isArray(value) ? value : String(value ?? "").split(","))
      .map((v) => String(v).trim())
      .filter(Boolean);
  const matchesValue = (value, selected) =>
    !selected ||
    String(value ?? "") === selected ||
    values(value).includes(selected);
  function syncFacetUrl() {
    const next = new URLSearchParams(window.location.hash.split("?")[1] || "");
    for (const [key, value] of Object.entries(facets)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    if (currentFilter !== "all") next.set("filter", currentFilter);
    else next.delete("filter");
    history.replaceState(
      history.state,
      "",
      `#/games${next.size ? `?${next}` : ""}`,
    );
    activeFilters.hidden = true;
    document.getElementById("page-title").textContent = originalTitle;
    document.getElementById("page-subtitle").textContent = originalSubtitle;
  }
  function populateFacets() {
    for (const [key, input] of Object.entries(facetInputs)) {
      const options = new Map();
      for (const game of games) {
        if (key === "series") {
          if (game.series_id != null)
            options.set(
              String(game.series_id),
              game.series?.name ?? String(game.series_id),
            );
        } else {
          for (const value of key === "platform"
            ? [game.platform].filter(Boolean)
            : values(game[key]))
            options.set(value, value);
        }
      }
      if (facets[key] && !options.has(facets[key]))
        options.set(facets[key], facets[key]);
      input.replaceChildren(input.options[0]);
      for (const [value, label] of [...options].sort((a, b) =>
        a[1].localeCompare(b[1]),
      ))
        input.add(new Option(label, value));
      input.value = facets[key];
    }
  }

  const originalTitle = document.getElementById("page-title").textContent;
  const originalSubtitle = document.getElementById("page-subtitle").textContent;
  const activeFilters = document.getElementById("active-filters");

  activeFilters.hidden = !(
    selectedPlatform ||
    selectedSeries ||
    selectedDeveloper ||
    selectedGenre
  );

  const platformParams = new URLSearchParams(params);
  platformParams.delete("platform");

  const seriesParams = new URLSearchParams(params);
  seriesParams.delete("series");

  const platformClearUrl = platformParams.toString()
    ? `#/games?${platformParams}`
    : "#/games";

  const seriesClearUrl = seriesParams.toString()
    ? `#/games?${seriesParams}`
    : "#/games";

  const grid = document.getElementById("game-grid");
  const gameList = document.getElementById("game-list");
  const gameListBody = document.getElementById("game-list-body");
  const empty = document.getElementById("empty-state");
  const count = document.getElementById("game-count");
  const search = document.getElementById("game-search");
  const sidebarSearch = document.getElementById("sidebar-search");
  const pagination = document.getElementById("game-pagination");
  const paginationInfo = document.getElementById("game-pagination-info");
  const pagePrev = document.getElementById("game-page-prev");
  const pageNext = document.getElementById("game-page-next");
  const pageNumbers = document.getElementById("game-page-numbers");
  const pageSizeSelect = document.getElementById("game-page-size");

  if (sidebarSearch?.value) {
    search.value = sidebarSearch.value;
  }
  const sortButton = document.getElementById("game-sort-button");
  const sortMenu = document.getElementById("game-sort-menu");
  const sortLabel = document.getElementById("game-sort-label");

  let currentSort = "title_asc";
  sortLabel.textContent = t(`games.sort.${currentSort}`);
  const sortText = (key) => {
    const button = sortMenu.querySelector(`[data-sort="${key}"]`);
    const translated = t(`games.sort.${key}`);
    return translated && translated !== `games.sort.${key}`
      ? translated
      : button?.textContent.trim() || key;
  };
  const sortColumn = () =>
    currentSort.startsWith("title_")
      ? "name"
      : currentSort === "recent"
        ? null
        : currentSort.split("_")[0];
  const sortAscending = () => currentSort.endsWith("_asc");
  const view = document.getElementById("game-view");

  let currentView = localStorage.getItem("gameView") || "large";

  function updateView() {
    const isList = currentView === "list";

    grid.hidden = isList;
    document.getElementById("game-list").hidden = !isList;

    grid.classList.toggle("small-view", currentView === "small");

    const labels = {
      large: t("games.view.large"),
      small: t("games.view.small"),
      list: t("games.view.list"),
    };

    const icons = {
      large: "layout-grid",
      small: "grid-3x3",
      list: "list",
    };

    document.getElementById("game-view-label").textContent =
      labels[currentView] ?? "Large";

    const icon = document.getElementById("game-view-icon");
    icon.setAttribute("data-lucide", icons[currentView] ?? "layout-grid");

    window.lucide?.createIcons();
  }

  updateView();
  updateListSortHeaders();

  const platformFilter = document.getElementById("active-platform-filter");
  const platformName = document.getElementById("active-platform-name");

  if (selectedPlatform) {
    platformFilter.querySelector("a").href = platformClearUrl;
    document.getElementById("page-title").textContent =
      `${selectedPlatform} Games`;

    document.getElementById("page-subtitle").textContent =
      `Showing games for ${selectedPlatform}`;

    platformName.textContent = selectedPlatform;
    platformFilter.hidden = false;
  }

  if (selectedSeries) {
    document.getElementById("clear-series-filter").href = seriesClearUrl;
    const seriesFilter = document.getElementById("active-series-filter");
    const seriesName = document.getElementById("active-series-name");

    seriesFilter.hidden = false;
    seriesName.textContent = "Series";

    document.getElementById("page-title").textContent = "Series Games";
    document.getElementById("page-subtitle").textContent =
      "Showing games from the selected franchise";
  }

  if (selectedDeveloper) {
    const developerFilter = document.getElementById("active-developer-filter");

    developerFilter.hidden = false;

    document.getElementById("active-developer-name").textContent =
      selectedDeveloper;

    document.getElementById("page-title").textContent =
      `${selectedDeveloper} Games`;

    const clearParams = new URLSearchParams(params);
    clearParams.delete("developer");

    document.getElementById("clear-developer-filter").href =
      clearParams.toString() ? `#/games?${clearParams}` : "#/games";
  }

  function createGameListRow(game) {
    const row = document.createElement("tr");

    row.className = "cursor-pointer transition hover:bg-slate-800/60";

    row.tabIndex = 0;
    row.setAttribute("aria-label", `View details for ${game.title}`);

    // Name
    const nameCell = document.createElement("td");
    nameCell.className =
      "px-4 py-3 font-semibold text-sky-600 dark:text-sky-400";
    nameCell.textContent = game.title;

    // Platform
    const platformCell = document.createElement("td");
    platformCell.className = "px-4 py-3 text-slate-600 dark:text-slate-300";
    platformCell.textContent = game.platform || "Unknown";

    // Status
    const statusCell = document.createElement("td");
    statusCell.className = "px-4 py-3";

    const status = document.createElement("span");
    status.className = "text-sm font-semibold";

    if (game.completed) {
      status.textContent = "✓ Completed";
      status.classList.add("text-emerald-700", "dark:text-green-400");
    } else if (game.in_progress) {
      status.textContent = "◷ In Progress";
      status.classList.add("text-amber-700", "dark:text-amber-400");
    } else {
      status.textContent = "Not Played";
      status.classList.add("text-slate-500", "dark:text-slate-400");
    }

    statusCell.append(status);

    // Year
    const yearCell = document.createElement("td");
    yearCell.className = "px-4 py-3 text-slate-600 dark:text-slate-400";
    yearCell.textContent = game.year ?? "—";

    const metadataCell = (key) => {
      const cell = document.createElement("td");
      cell.className = "px-4 py-3 text-slate-600 dark:text-slate-300";
      cell.textContent = values(game[key]).join(", ") || "—";
      return cell;
    };
    row.append(
      nameCell,
      platformCell,
      metadataCell("genre"),
      metadataCell("developer"),
      statusCell,
      yearCell,
    );

    function openGame() {
      if (window.location.hash.startsWith("#/games")) {
        sessionStorage.setItem("gameDetailsReturnUrl", window.location.hash);
      }

      window.location.hash = `#/game?id=${game.id}`;
    }

    row.addEventListener("click", openGame);

    row.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        openGame();
      }
    });

    return row;
  }
  function renderPagination(total) {
    totalPages = Math.max(1, Math.ceil(total / pageSize));
    currentPage = Math.min(currentPage, totalPages);

    pagination.hidden = total === 0;

    const start = (currentPage - 1) * pageSize;
    const end = Math.min(start + pageSize, total);

    paginationInfo.textContent = `Showing ${start + 1}–${end} of ${total} games`;

    pagePrev.disabled = currentPage === 1;
    pageNext.disabled = currentPage === totalPages;

    pageNumbers.replaceChildren();

    const firstPage = Math.max(1, Math.min(currentPage - 2, totalPages - 4));

    const lastPage = Math.min(totalPages, firstPage + 4);

    for (let page = firstPage; page <= lastPage; page++) {
      const button = document.createElement("button");

      button.type = "button";
      button.className = "filter-pill";
      button.textContent = page;

      button.classList.toggle("selected", page === currentPage);

      if (page === currentPage) {
        button.setAttribute("aria-current", "page");
      }

      button.addEventListener("click", () => {
        currentPage = page;
        renderGames(false);
      });

      pageNumbers.append(button);
    }

    return start;
  }
  function renderGames(resetPage = true) {
    if (resetPage !== false) currentPage = 1;
    const query = search.value.trim().toLowerCase();

    const filtered = games.filter((game) => {
      const matchesSearch =
        `${game.title} ${game.platform ?? ""} ${game.genre ?? ""} ${game.developer ?? ""}`
          .toLowerCase()
          .includes(query);

      const matchesFilter =
        currentFilter === "all" ||
        (currentFilter === "favorites" && game.favorite) ||
        (currentFilter === "not_played" &&
          !game.in_progress &&
          !game.completed) ||
        (currentFilter === "in_progress" &&
          game.in_progress &&
          !game.completed) ||
        (currentFilter === "completed" && game.completed);

      const matchesPlatform =
        !facets.platform || game.platform === facets.platform;

      const matchesSeries =
        !facets.series || String(game.series_id) === facets.series;

      const matchesDeveloper = matchesValue(game.developer, facets.developer);

      const matchesGenre = matchesValue(game.genre, facets.genre);

      return (
        matchesSearch &&
        matchesFilter &&
        matchesPlatform &&
        matchesSeries &&
        matchesDeveloper &&
        matchesGenre
      );
    });

    filtered.sort((a, b) => {
      switch (currentSort) {
        case "title_asc":
          return a.title.localeCompare(b.title);

        case "title_desc":
          return b.title.localeCompare(a.title);

        case "year_desc":
          return (b.year ?? 0) - (a.year ?? 0);

        case "year_asc":
          return (a.year ?? 9999) - (b.year ?? 9999);

        case "recent":
          return new Date(b.created_at ?? 0) - new Date(a.created_at ?? 0);

        default: {
          const key = sortColumn();
          const getValue = (game) =>
            key === "series"
              ? (game.series?.name ?? "")
              : key === "status"
                ? game.completed
                  ? "Completed"
                  : game.in_progress
                    ? "In Progress"
                    : "Not Played"
                : values(game[key])
                    .sort((a, b) => a.localeCompare(b))
                    .join(", ");
          const left = getValue(a),
            right = getValue(b);
          if (!left || !right)
            return left ? -1 : right ? 1 : a.title.localeCompare(b.title);
          return (
            (sortAscending() ? 1 : -1) * left.localeCompare(right) ||
            a.title.localeCompare(b.title)
          );
        }
      }
    });

    grid.replaceChildren();
    gameListBody.replaceChildren();

    count.textContent = `${filtered.length} ${t("page_headings.games.count_label")}`;

    empty.hidden = filtered.length > 0;

    const heading = empty.querySelector("h2");
    const description = empty.querySelector("p");

    heading.textContent = games.length
      ? "No matching games"
      : "No games to display yet";

    description.textContent = games.length
      ? "Try another search or filter."
      : "Once your database is connected, your collection will appear here automatically.";

    const start = renderPagination(filtered.length);
    const visibleGames = filtered.slice(start, start + pageSize);

    for (const game of visibleGames) {
      if (currentView === "list") {
        gameListBody.append(createGameListRow(game));
      } else {
        grid.append(createGameCard(game));
      }
    }
  }

  function updateListSortHeaders() {
    document.querySelectorAll("[data-list-sort]").forEach((button) => {
      const isActive = button.dataset.listSort === sortColumn();
      const header = button.closest("th");

      if (header) {
        header.setAttribute(
          "aria-sort",
          isActive ? (sortAscending() ? "ascending" : "descending") : "none",
        );
      }
      const icon = button.querySelector("i, svg");

      button.classList.toggle("text-sky-400", isActive);

      if (icon) {
        icon.setAttribute(
          "data-lucide",
          isActive
            ? sortAscending()
              ? "arrow-up"
              : "arrow-down"
            : "arrow-down-up",
        );
      }
    });

    window.lucide?.createIcons();
  }

  document.querySelectorAll("[data-list-sort]").forEach((button) => {
    button.addEventListener(
      "click",
      () => {
        const column = button.dataset.listSort;

        const key = column === "name" ? "title" : column;
        currentSort = `${key}_${sortColumn() === column && sortAscending() ? "desc" : "asc"}`;
        sortLabel.textContent = sortText(currentSort);
        updateListSortHeaders();
        renderGames();
      },
      { signal },
    );
  });

  for (const [key, input] of Object.entries(facetInputs)) {
    input.addEventListener(
      "change",
      () => {
        facets[key] = input.value;
        syncFacetUrl();
        renderGames();
      },
      { signal },
    );
  }
  document.getElementById("game-filter-reset").addEventListener(
    "click",
    () => {
      for (const [key, input] of Object.entries(facetInputs)) {
        facets[key] = "";
        input.value = "";
      }
      syncFacetUrl();
      search.value = "";

      if (sidebarSearch) sidebarSearch.value = "";
      renderGames();
    },
    { signal },
  );
  search.addEventListener("input", renderGames, { signal });
  pagePrev.addEventListener(
    "click",
    () => {
      if (currentPage > 1) {
        currentPage--;
        renderGames(false);
      }
    },
    { signal },
  );

  pageNext.addEventListener(
    "click",
    () => {
      if (currentPage < totalPages) {
        currentPage++;
        renderGames(false);
      }
    },
    { signal },
  );

  pageSizeSelect.addEventListener(
    "change",
    () => {
      pageSize = Number(pageSizeSelect.value);
      renderGames();
    },
    { signal },
  );
  sortButton.addEventListener(
    "click",
    () => {
      const isOpen = !sortMenu.hidden;
      sortMenu.hidden = isOpen;
      sortButton.setAttribute("aria-expanded", String(!isOpen));
    },
    { signal },
  );

  sortMenu.querySelectorAll("[data-sort]").forEach((button) => {
    button.addEventListener(
      "click",
      () => {
        currentSort = button.dataset.sort;
        sortLabel.textContent = sortText(currentSort);

        updateListSortHeaders();

        sortMenu.hidden = true;

        sortButton.setAttribute("aria-expanded", "false");

        renderGames();
      },
      { signal },
    );
  });

  document.addEventListener(
    "click",
    (event) => {
      if (!sortButton.closest(".sort-control").contains(event.target)) {
        sortMenu.hidden = true;
        sortButton.setAttribute("aria-expanded", "false");
      }
    },
    { signal },
  );

  view.addEventListener(
    "click",
    () => {
      const viewModes = ["large", "small", "list"];
      const currentIndex = viewModes.indexOf(currentView);

      currentView = viewModes[(currentIndex + 1) % viewModes.length];

      localStorage.setItem("gameView", currentView);

      updateView();
      renderGames(false);
      view.blur();
    },
    { signal },
  );

  document.querySelectorAll("[data-filter]").forEach((button) => {
    button.classList.toggle(
      "selected",
      button.dataset.filter === currentFilter,
    );
    button.addEventListener(
      "click",
      () => {
        currentFilter = button.dataset.filter;
        syncFacetUrl();

        document.querySelectorAll("[data-filter]").forEach((item) => {
          item.classList.toggle("selected", item === button);
        });

        renderGames();
      },
      { signal },
    );
  });

  try {
    const data = await getGames();

    games = data.map((game) => ({
      ...game,
      platform: game.platforms?.name,
      year: game.release_year,
    }));

    const seriesIds = [
      ...new Set(
        games
          .filter((game) => game.series_id != null && !game.series?.name)
          .map((game) => game.series_id),
      ),
    ];
    if (seriesIds.length) {
      const { data: seriesRows, error } = await supabase
        .from("series")
        .select("id,name")
        .in("id", seriesIds);
      if (error) console.error("Failed to load series names:", error);
      const names = new Map(
        (seriesRows ?? []).map((row) => [String(row.id), row.name]),
      );
      for (const game of games)
        if (!game.series?.name && names.has(String(game.series_id)))
          game.series = { name: names.get(String(game.series_id)) };
    }
    if (selectedSeries) {
      const selectedGame = games.find(
        (game) => String(game.series_id) === selectedSeries,
      );

      const { data: selectedSeriesData, error: seriesError } = await supabase
        .from("series")
        .select("name")
        .eq("id", selectedSeries)
        .maybeSingle();

      if (seriesError) {
        console.error("Failed to load series name:", seriesError);
      }

      const name =
        selectedSeriesData?.name ??
        selectedGame?.series?.name ??
        "Unknown Series";

      document.getElementById("active-series-name").textContent = name;
      document.getElementById("page-title").textContent = `${name} Games`;
    }

    if (selectedGenre) {
      document.getElementById("active-genre-filter").hidden = false;

      document.getElementById("active-genre-name").textContent = selectedGenre;

      document.getElementById("page-title").textContent =
        `${selectedGenre} Games`;

      const clearParams = new URLSearchParams(params);
      clearParams.delete("genre");

      document.getElementById("clear-genre-filter").href =
        clearParams.toString() ? `#/games?${clearParams}` : "#/games";
    }

    populateFacets();
    renderGames();
  } catch (error) {
    console.error("Failed to load games:", error);
  }

  return () => controller.abort();
}
