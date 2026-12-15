import { t, getLanguage } from "../i18n.js";
import { confirmDialog } from "./confirmDialog.js";
import {
  getGameCollection,
  addCollectionItem,
  updateCollectionItem,
  deleteCollectionItem,
} from "../api/gameCollection.js";

export async function initGameCollection(gameId) {
  const list = document.getElementById("collection-list");
  const empty = document.getElementById("collection-empty");
  const errorMessage = document.getElementById("collection-error");

  const dialog = document.getElementById("collection-dialog");
  const form = document.getElementById("collection-form");
  const dialogTitle = document.getElementById("collection-dialog-title");
  const formError = document.getElementById("collection-form-error");

  const addButton = document.getElementById("collection-add");
  const cancelButton = document.getElementById("collection-cancel");
  const saveButton = document.getElementById("collection-save");

  let editingItemId = null;

  // ==========================================
  // FORM
  // ==========================================

  function openDialog(item = null) {
    form.reset();
    formError.hidden = true;

    editingItemId = item?.id ?? null;

    dialogTitle.textContent = t(
      item ? "game_collection.edit_title" : "game_collection.add_title",
    );

    if (item) {
      for (const [key, value] of Object.entries(item)) {
        const field = form.elements.namedItem(key);

        if (field) {
          field.value = value ?? "";
        }
      }
    }

    dialog.showModal();
  }

  addButton.addEventListener("click", () => {
    openDialog();
  });

  cancelButton.addEventListener("click", () => {
    dialog.close();
  });

  form.addEventListener("submit", async (event) => {
    event.preventDefault();

    formError.hidden = true;

    const item = Object.fromEntries(new FormData(form));

    item.purchase_price =
      item.purchase_price === "" ? null : Number(item.purchase_price);

    item.purchase_currency =
      item.purchase_currency.trim().toUpperCase() || null;

    if ((item.purchase_price === null) !== (item.purchase_currency === null)) {
      formError.textContent = t("game_collection.price_currency_required");

      formError.hidden = false;
      return;
    }

    saveButton.disabled = true;
    cancelButton.disabled = true;

    saveButton.textContent = t("game_collection.saving");

    try {
      if (editingItemId !== null) {
        await updateCollectionItem(gameId, editingItemId, item);
      } else {
        await addCollectionItem(gameId, item);
      }

      dialog.close();

      await loadCollection();
    } catch (error) {
      console.error("Failed to save collection item:", error);

      formError.textContent = t("game_collection.error_save");

      formError.hidden = false;
    } finally {
      saveButton.disabled = false;
      cancelButton.disabled = false;

      saveButton.textContent = t("game_collection.save");
    }
  });

  dialog.addEventListener("cancel", (event) => {
    if (saveButton.disabled) {
      event.preventDefault();
    }
  });

  // ==========================================
  // DELETE
  // ==========================================

  async function removeItem(item) {
    const confirmed = await confirmDialog({
      title: t("game_collection.delete_title"),
      message: t("game_collection.delete_message"),
      confirmText: t("game_collection.delete"),
      cancelText: t("common.cancel"),
    });

    if (!confirmed) return;

    try {
      await deleteCollectionItem(gameId, item.id);

      await loadCollection();
    } catch (error) {
      console.error("Failed to delete collection item:", error);

      await confirmDialog({
        title: t("game_collection.delete_title"),
        message: t("game_collection.error_delete"),
        alertOnly: true,
      });
    }
  }

  // ==========================================
  // FORMATTING
  // ==========================================

  function formatPrice(amount, currency) {
    return new Intl.NumberFormat(getLanguage(), {
      style: "currency",
      currency,
    }).format(amount);
  }

  function formatDate(value) {
    return new Intl.DateTimeFormat(getLanguage(), {
      dateStyle: "medium",
      timeZone: "UTC",
    }).format(new Date(`${value}T00:00:00Z`));
  }

  function createField(label, value) {
    const field = document.createElement("div");

    const heading = document.createElement("p");
    heading.className = "text-xs uppercase text-slate-400";
    heading.textContent = label;

    const content = document.createElement("p");
    content.className = "mt-1 font-semibold break-words";
    content.textContent = value;

    field.append(heading, content);

    return field;
  }

  // ==========================================
  // COLLECTION CARD
  // ==========================================

  function createCollectionCard(item) {
    const card = document.createElement("div");

    card.className = "rounded-xl border border-slate-600/30 p-5";

    card.innerHTML = `
      <div class="mb-5 flex items-start justify-between gap-4">
        <div class="min-w-0 flex-1">
          <h3 class="text-lg font-bold" data-edition></h3>
          <p class="mt-1 text-sm text-slate-400" data-ownership></p>
        </div>

        <div class="flex shrink-0 items-center gap-2">
          <button type="button" class="btn-edit" data-edit>
            <i data-lucide="pencil"></i>
          </button>

          <button type="button" class="btn-delete" data-delete>
            <i data-lucide="trash-2"></i>
          </button>
        </div>
      </div>

      <div
        class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
        data-fields
      ></div>

      <div class="mt-5 border-t border-slate-600/30 pt-4"
        data-notes hidden>
        <p class="mb-2 text-xs uppercase text-slate-400"
          data-notes-label></p>
        <p class="whitespace-pre-wrap break-words"
          data-notes-text></p>
      </div>
    `;

    card.querySelector("[data-edition]").textContent =
      item.edition || t("game_collection.copy");

    card.querySelector("[data-ownership]").textContent = t(
      `game_collection.options.${item.ownership}`,
    );

    const editButton = card.querySelector("[data-edit]");
    const deleteButton = card.querySelector("[data-delete]");

    editButton.setAttribute("aria-label", t("game_collection.edit_title"));

    deleteButton.setAttribute("aria-label", t("game_collection.delete"));

    editButton.addEventListener("click", () => {
      openDialog(item);
    });

    deleteButton.addEventListener("click", () => {
      removeItem(item);
    });

    const fields = card.querySelector("[data-fields]");

    const conditionColors = {
      new: "bg-green-100 text-green-800 border-green-200 dark:bg-green-900/40 dark:text-green-300 dark:border-green-800",

      excellent:
        "bg-emerald-100 text-emerald-700 border-emerald-200 dark:bg-emerald-900/40 dark:text-emerald-300 dark:border-emerald-800",

      very_good:
        "bg-lime-100 text-lime-800 border-lime-200 dark:bg-lime-900/40 dark:text-lime-300 dark:border-lime-800",

      good: "bg-yellow-100 text-yellow-800 border-yellow-200 dark:bg-yellow-900/40 dark:text-yellow-300 dark:border-yellow-800",

      fair: "bg-orange-100 text-orange-700 border-orange-200 dark:bg-orange-900/40 dark:text-orange-300 dark:border-orange-800",

      poor: "bg-red-100 text-red-700 border-red-200 dark:bg-red-900/40 dark:text-red-300 dark:border-red-800",
    };

    for (const key of ["format", "completeness", "condition", "region"]) {
      if (!item[key]) continue;

      const field = createField(
        t(`game_collection.${key}`),
        t(`game_collection.options.${item[key]}`),
      );

      if (key === "condition" && conditionColors[item.condition]) {
        field.lastElementChild.className = `mt-1 inline-flex items-center rounded-full border px-3 py-1 text-xs font-medium ${conditionColors[item.condition]}`;
      }
      fields.append(field);
    }

    if (item.purchase_date) {
      fields.append(
        createField(
          t("game_collection.purchase_date"),
          formatDate(item.purchase_date),
        ),
      );
    }

    if (item.purchase_price !== null && item.purchase_currency) {
      fields.append(
        createField(
          t("game_collection.purchase_price"),
          formatPrice(item.purchase_price, item.purchase_currency),
        ),
      );
    }

    if (item.purchased_from) {
      fields.append(
        createField(t("game_collection.purchased_from"), item.purchased_from),
      );
    }

    if (item.notes) {
      card.querySelector("[data-notes]").hidden = false;

      card.querySelector("[data-notes-label]").textContent = t(
        "game_collection.notes",
      );

      card.querySelector("[data-notes-text]").textContent = item.notes;
    }

    return card;
  }

  // ==========================================
  // LOAD COLLECTION
  // ==========================================

  async function loadCollection() {
    errorMessage.hidden = true;

    try {
      const items = await getGameCollection(gameId);

      list.replaceChildren();

      empty.hidden = items.length > 0;

      for (const item of items) {
        list.append(createCollectionCard(item));
      }

      window.lucide?.createIcons();
    } catch (error) {
      console.error("Failed to load collection:", error);

      empty.hidden = true;

      errorMessage.textContent = t("game_collection.error_load");

      errorMessage.hidden = false;
    }
  }

  await loadCollection();
}
