import { supabase } from "../supabase.js";
import { getRetroResources } from "../api/websites.js";
import { t } from "../i18n.js";

// Resolve relative to this module, so deployment under a project subpath works.
const DESCRIPTIONS_URL = new URL(
  "../../data/websiteDescriptions.json",
  import.meta.url,
);

export async function initWebsites() {
  const searchInput = document.getElementById("retro-resources-search");
  const categorySelect = document.getElementById("retro-resources-category");
  const countElement = document.getElementById("retro-resources-count");
  const tableBody = document.getElementById("retro-resources-list");
  const emptyElement = document.getElementById("retro-resources-empty");
  const errorElement = document.getElementById("retro-resources-error");

  if (!tableBody) return;

  let resources = [];
  let descriptions = {};
  function getCurrentLanguage() {
    return (document.documentElement.lang || "en").toLowerCase().split("-")[0];
  }
  function getDescription(resource) {
    return (
      descriptions[String(resource.id)]?.[getCurrentLanguage()] ||
      resource.description ||
      ""
    );
  }

  function render() {
    const query = searchInput?.value.trim().toLocaleLowerCase() || "";
    const category = categorySelect?.value || "";
    const language = getCurrentLanguage();

    const filtered = resources.filter((resource) => {
      const matchesCategory = !category || resource.category === category;
      const matchesSearch =
        !query ||
        [resource.name, resource.category, getDescription(resource)].some(
          (value) =>
            String(value ?? "")
              .toLocaleLowerCase()
              .includes(query),
        );

      return matchesCategory && matchesSearch;
    });

    filtered.sort((a, b) =>
      a.name.localeCompare(b.name, language, { sensitivity: "base" }),
    );
    tableBody.replaceChildren();
    for (const resource of filtered) {
      let url;
      try {
        url = new URL(resource.url);
        if (url.protocol !== "https:") continue;
      } catch {
        continue;
      }
      const card = document.createElement("a");
      card.href = url.href;
      card.target = "_blank";
      card.rel = "noopener noreferrer";
      card.className =
        "game-card cursor-pointer w-full flex items-center gap-4 p-5";
      const thumbnail = document.createElement("div");
      thumbnail.className =
        "flex h-24 w-24 sm:h-28 sm:w-28 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-400/30 text-cyan-500";
      thumbnail.innerHTML =
        '<i data-lucide="globe" class="h-10 w-10" aria-hidden="true"></i>';
      if (resource.coverUrl) {
        const img = document.createElement("img");
        img.src = resource.coverUrl;
        img.alt = "";
        img.className = "h-full w-full object-contain";
        img.addEventListener("load", () => thumbnail.replaceChildren(img), {
          once: true,
        });
      }
      const content = document.createElement("div");
      content.className = "flex-1 min-w-0 flex flex-col gap-2";
      const name = document.createElement("h2");
      name.className = "table-name text-lg font-bold break-words";
      name.textContent = resource.name;
      const category = document.createElement("span");
      category.className = "count-chip self-start";
      category.textContent = resource.category;
      const description = document.createElement("p");
      description.className = "table-muted text-sm break-words";
      description.textContent = getDescription(resource);
      content.append(name, category, description);
      card.append(thumbnail, content);
      tableBody.append(card);
    }
    window.lucide?.createIcons();

    if (countElement) {
      countElement.textContent = `${filtered.length} ${t("retro_resources.count_label")}`;
    }

    if (emptyElement) emptyElement.hidden = filtered.length > 0;
  }

  try {
    // Translation data is optional; a missing file never prevents the page loading.
    const [loadedResources, loadedDescriptions] = await Promise.all([
      getRetroResources(),
      fetch(DESCRIPTIONS_URL)
        .then((response) => {
          if (!response.ok) throw new Error(`HTTP ${response.status}`);
          return response.json();
        })
        .catch((error) => {
          console.warn(
            "Website descriptions unavailable; using English:",
            error,
          );
          return {};
        }),
    ]);

    resources = await Promise.all(
      loadedResources.map(async (resource) => {
        if (!resource.image_path) return resource;
        try {
          const { data, error } = await supabase.storage
            .from("website-covers")
            .createSignedUrl(resource.image_path, 3600);
          if (error) throw error;
          return { ...resource, coverUrl: data.signedUrl };
        } catch (error) {
          console.warn("Website cover unavailable:", error);
          return resource;
        }
      }),
    );
    descriptions =
      loadedDescriptions && typeof loadedDescriptions === "object"
        ? loadedDescriptions
        : {};

    // Build category filter from actual database values.
    const categories = [
      ...new Set(
        resources.map((resource) => resource.category).filter(Boolean),
      ),
    ].sort();

    for (const category of categories) {
      const option = document.createElement("option");
      option.value = category;
      option.textContent = category;
      categorySelect.append(option);
    }

    searchInput?.addEventListener("input", render);
    categorySelect?.addEventListener("change", render);

    // Refresh descriptions when the app changes the document language.
    // Disconnect when this page is removed from the SPA.
    const languageObserver = new MutationObserver(() => {
      if (!tableBody.isConnected) {
        languageObserver.disconnect();
        return;
      }
      render();
    });
    languageObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["lang"],
    });

    render();
  } catch (error) {
    console.error("Failed to initialize Retro Resources:", error);

    if (countElement) countElement.textContent = "";
    if (errorElement) {
      errorElement.textContent = t("retro_resources.error_loading");
      errorElement.hidden = false;
    }
  }
}
