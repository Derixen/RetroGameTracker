export function initTableSort(table) {
  if (!table || table.dataset.sortInitialized) return;

  const tbody = table.querySelector("tbody");
  if (!tbody) return;

  table.dataset.sortInitialized = "true";

  const headers = table.querySelectorAll("th[data-sort]");

  headers.forEach((header) => {
    header.classList.add("sortable-header");

    const indicator = document.createElement("span");
    indicator.className = "sort-indicator";
    indicator.textContent = "↕";
    header.append(indicator);

    header.addEventListener("click", () => {
      const column = header.cellIndex;
      const type = header.dataset.sort;

      const ascending = header.dataset.direction !== "asc";

      headers.forEach((item) => {
        delete item.dataset.direction;
        item.setAttribute("aria-sort", "none");
        item.querySelector(".sort-indicator").textContent = "↕";
      });

      header.dataset.direction = ascending ? "asc" : "desc";
      header.setAttribute("aria-sort", ascending ? "ascending" : "descending");

      indicator.textContent = ascending ? "↑" : "↓";

      const rows = Array.from(tbody.rows);

      rows.sort((a, b) => {
        const first = a.cells[column];
        const second = b.cells[column];

        const valueA = first.dataset.sortValue ?? first.textContent.trim();
        const valueB = second.dataset.sortValue ?? second.textContent.trim();

        const result =
          type === "number"
            ? Number(valueA) - Number(valueB)
            : valueA.localeCompare(valueB, undefined, {
                numeric: true,
                sensitivity: "base",
              });

        return ascending ? result : -result;
      });

      tbody.append(...rows);
    });
  });
}
