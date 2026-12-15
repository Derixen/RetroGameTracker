import { t } from "../i18n.js";

export function visibleSectionsDialog(sections, preferences = {}) {
  return new Promise((resolve) => {
    const dialog = document.createElement("dialog");

    dialog.className =
      "confirm-dialog w-full max-w-sm rounded-xl p-6 shadow-2xl";

    dialog.innerHTML = `
      <h2 class="mb-3 text-xl font-bold"></h2>

      <p class="mb-6 text-sm opacity-70" data-description></p>

      <div class="mb-6 space-y-4" data-sections></div>

      <p class="mb-6 text-xs opacity-70" data-note></p>

      <div class="flex justify-end gap-3">
        <button
          type="button"
          data-cancel
          class="confirm-dialog-cancel rounded-lg border px-4 py-2 text-sm"
        ></button>

        <button
          type="button"
          data-save
          class="rounded-lg bg-pink-500 px-4 py-2 text-sm font-semibold text-white hover:bg-pink-600"
        ></button>
      </div>
    `;

    dialog.querySelector("h2").textContent = t("visible_sections.title");

    dialog.querySelector("[data-description]").textContent = t(
      "visible_sections.description",
    );

    dialog.querySelector("[data-note]").textContent = t(
      "visible_sections.note",
    );

    dialog.querySelector("[data-cancel]").textContent = t(
      "visible_sections.cancel",
    );

    dialog.querySelector("[data-save]").textContent = t(
      "visible_sections.save",
    );

    const container = dialog.querySelector("[data-sections]");
    const inputs = new Map();

    for (const section of sections) {
      const label = document.createElement("label");

      label.className =
        "flex cursor-pointer items-center justify-between gap-4";

      const text = document.createElement("span");
      text.className = "text-sm";
      text.textContent = section.label;

      const checkbox = document.createElement("input");

      checkbox.type = "checkbox";
      checkbox.className = "h-4 w-4 accent-pink-500";
      checkbox.checked = preferences[section.key] !== false;

      inputs.set(section.key, checkbox);

      label.append(text, checkbox);
      container.append(label);
    }

    function finish(result) {
      dialog.close();
      dialog.remove();
      resolve(result);
    }

    dialog.querySelector("[data-cancel]").onclick = () => {
      finish(null);
    };

    dialog.querySelector("[data-save]").onclick = () => {
      const result = { ...preferences };

      for (const [key, checkbox] of inputs) {
        result[key] = checkbox.checked;
      }

      finish(result);
    };

    dialog.addEventListener("cancel", (event) => {
      event.preventDefault();
      finish(null);
    });

    document.body.append(dialog);
    dialog.showModal();
  });
}
