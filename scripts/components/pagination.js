import { t } from "../i18n.js";

export function createPagination(container, onPageChange) {
  let currentPage = 1;
  let pageSize = 24;
  let totalPages = 1;

  container.innerHTML = `
    <div class="flex flex-col items-center gap-3">
      <div class="flex flex-wrap items-center justify-center gap-2">
        <button type="button" data-prev class="filter-pill"
          aria-label="${t("pagination.previous")}">
          <i data-lucide="chevron-left"></i>
        </button>

        <div data-pages
          class="flex flex-wrap items-center justify-center gap-2">
        </div>

        <button type="button" data-next class="filter-pill"
          aria-label="${t("pagination.next")}">
          <i data-lucide="chevron-right"></i>
        </button>

        <select data-size
          class="theme-input px-3 py-2 text-sm"
          style="width: 80px; flex-shrink: 0;"
          aria-label="${t("pagination.page_size")}">
          <option value="24">24</option>
          <option value="48">48</option>
          <option value="96">96</option>
        </select>
      </div>

      <span data-info class="text-sm opacity-70"
        aria-live="polite"></span>
    </div>
  `;

  const prev = container.querySelector("[data-prev]");
  const next = container.querySelector("[data-next]");
  const pages = container.querySelector("[data-pages]");
  const size = container.querySelector("[data-size]");
  const info = container.querySelector("[data-info]");

  function render(total) {
    totalPages = Math.max(1, Math.ceil(total / pageSize));
    currentPage = Math.min(currentPage, totalPages);

    container.hidden = total === 0;

    const start = (currentPage - 1) * pageSize;
    const end = Math.min(start + pageSize, total);

    info.textContent = t("pagination.showing", {
      start: total ? start + 1 : 0,
      end,
      total,
    });

    prev.disabled = currentPage === 1;
    next.disabled = currentPage === totalPages;

    pages.replaceChildren();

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
        onPageChange();
      });

      pages.append(button);
    }

    return { start, end };
  }

  prev.addEventListener("click", () => {
    if (currentPage > 1) {
      currentPage--;
      onPageChange();
    }
  });

  next.addEventListener("click", () => {
    if (currentPage < totalPages) {
      currentPage++;
      onPageChange();
    }
  });

  size.addEventListener("change", () => {
    pageSize = Number(size.value);
    currentPage = 1;
    onPageChange();
  });

  function reset() {
    currentPage = 1;
  }

  window.lucide?.createIcons();

  return { render, reset };
}
