import { supabase } from "../supabase.js";
import {
  getAdminRetroResources,
  addRetroResource,
  updateRetroResource,
  deleteRetroResource,
} from "../api/websites.js";

import { confirmDialog } from "../components/confirmDialog.js";
import { t } from "../i18n.js";

export async function initAdminWebsites() {
  const $ = (id) => document.getElementById(id);

  const search = $("admin-resources-search");
  const list = $("admin-resources-list");
  const loading = $("admin-resources-loading");
  const empty = $("admin-resources-empty");
  const errorElement = $("admin-resources-error");
  const addButton = $("admin-resources-add");

  const dialog = $("admin-resource-dialog");
  const form = $("admin-resource-form");
  const dialogTitle = $("admin-resource-dialog-title");
  const formError = $("admin-resource-form-error");
  const saveButton = $("admin-resource-save");
  const cancelButton = $("admin-resource-cancel");

  if (!list || !dialog || !form) return;

  let resources = [];
  let editingId = null;
  let oldPath = null,
    oldUrl = null,
    previewUrl = null,
    removeCover = false,
    saving = false;
  const bucket = supabase.storage.from("website-covers");
  const image = $("admin-resource-image"),
    preview = $("admin-resource-preview"),
    remove = $("admin-resource-remove-image");
  const extensions = {
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
  };
  function clearPreview() {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl = null;
  }
  function showPreview(url) {
    preview.hidden = !url;
    if (url) preview.src = url;
    else preview.removeAttribute("src");
    remove.hidden = !url && (!oldPath || removeCover);
  }
  function validate(file) {
    if (!Object.hasOwn(extensions, file.type) || file.size > 5 * 1024 * 1024)
      throw new Error(t("admin_retro_resources.invalid_cover"));
  }
  async function cleanup(path) {
    if (!path) return;
    try {
      const { error } = await bucket.remove([path]);
      if (error) throw error;
    } catch (error) {
      console.warn("Cover cleanup failed:", error);
    }
  }
  image.addEventListener("change", () => {
    clearPreview();
    formError.hidden = true;
    const file = image.files[0];
    if (file) {
      try {
        validate(file);
        previewUrl = URL.createObjectURL(file);
        removeCover = false;
      } catch (error) {
        image.value = "";
        showError(formError, error.message);
      }
    }
    showPreview(previewUrl || (removeCover ? null : oldUrl));
  });
  remove.addEventListener("click", () => {
    clearPreview();
    image.value = "";
    removeCover = true;
    showPreview(null);
  });
  dialog.addEventListener("close", clearPreview);
  dialog.addEventListener("cancel", (event) => {
    if (saving) event.preventDefault();
  });

  const fields = {
    name: $("admin-resource-name"),
    url: $("admin-resource-url"),
    category: $("admin-resource-category"),
    description: $("admin-resource-description"),
    sort_order: $("admin-resource-order"),
    is_visible: $("admin-resource-visible"),
  };

  function showError(element, message) {
    element.textContent = message;
    element.hidden = false;
  }

  function render() {
    const query = search.value.trim().toLocaleLowerCase();

    const filtered = resources.filter((resource) =>
      [
        resource.name,
        resource.category,
        resource.url,
        resource.description,
      ].some((value) =>
        String(value ?? "")
          .toLocaleLowerCase()
          .includes(query),
      ),
    );

    list.replaceChildren();
    empty.hidden = filtered.length > 0;

    for (const resource of filtered) {
      const row = document.createElement("tr");
      row.className = "border-t border-slate-500/20";

      const nameCell = document.createElement("td");
      nameCell.className = "px-5 py-4 font-semibold";
      nameCell.textContent = resource.name;

      const categoryCell = document.createElement("td");
      categoryCell.className = "px-5 py-4";
      categoryCell.textContent = resource.category;

      const visibleCell = document.createElement("td");
      visibleCell.className = "px-5 py-4";

      visibleCell.textContent = resource.is_visible
        ? t("admin_retro_resources.visible_status")
        : t("admin_retro_resources.hidden_status");

      const actionsCell = document.createElement("td");
      actionsCell.className = "px-5 py-4 text-right";

      const actions = document.createElement("div");
      actions.className = "flex justify-end gap-2";

      const editButton = document.createElement("button");
      editButton.type = "button";
      editButton.className = "btn-table-edit";
      editButton.textContent = t("admin_retro_resources.edit");

      editButton.addEventListener("click", () => openDialog(resource));

      const deleteButton = document.createElement("button");
      deleteButton.type = "button";
      deleteButton.className = "btn-table-delete";
      deleteButton.textContent = t("admin_retro_resources.delete");

      deleteButton.addEventListener("click", async () => {
        const message = t("admin_retro_resources.delete_message").replace(
          "{name}",
          resource.name,
        );

        const confirmed = await confirmDialog({
          title: t("admin_retro_resources.delete_title"),
          message,
          confirmText: t("admin_retro_resources.delete"),
        });

        if (!confirmed) return;

        deleteButton.disabled = true;
        errorElement.hidden = true;

        try {
          await deleteRetroResource(resource.id);
          await cleanup(resource.image_path);
          await loadResources();
        } catch (error) {
          showError(
            errorElement,
            error.message || t("admin_retro_resources.error_deleting"),
          );

          deleteButton.disabled = false;
        }
      });

      actions.append(editButton, deleteButton);
      actionsCell.append(actions);

      row.append(nameCell, categoryCell, visibleCell, actionsCell);
      list.append(row);
    }
  }

  async function loadResources() {
    loading.hidden = false;
    empty.hidden = true;
    errorElement.hidden = true;

    try {
      resources = await getAdminRetroResources();
      render();
    } catch (error) {
      console.error("Failed to load resources:", error);

      list.replaceChildren();
      empty.hidden = true;

      showError(
        errorElement,
        error.message || t("admin_retro_resources.error_loading"),
      );
    } finally {
      loading.hidden = true;
    }
  }

  async function openDialog(resource = null) {
    editingId = resource?.id ?? null;

    form.reset();
    formError.hidden = true;

    dialogTitle.textContent = resource
      ? t("admin_retro_resources.edit_resource")
      : t("admin_retro_resources.add_resource");

    fields.name.value = resource?.name ?? "";
    fields.url.value = resource?.url ?? "";
    fields.category.value = resource?.category ?? "";
    fields.description.value = resource?.description ?? "";
    fields.sort_order.value = resource?.sort_order ?? 0;
    fields.is_visible.checked = resource?.is_visible ?? true;

    clearPreview();
    oldPath = resource?.image_path ?? null;
    oldUrl = null;
    removeCover = false;
    showPreview(null);
    dialog.showModal();
    if (oldPath) {
      const path = oldPath;
      try {
        const { data, error } = await bucket.createSignedUrl(path, 3600);
        if (error) throw error;
        if (
          dialog.open &&
          oldPath === path &&
          !removeCover &&
          !image.files.length
        ) {
          oldUrl = data.signedUrl;
          showPreview(oldUrl);
        }
      } catch (error) {
        console.warn("Cover preview unavailable:", error);
      }
    }
  }

  addButton.addEventListener("click", () => openDialog());

  cancelButton.addEventListener("click", () => dialog.close());

  search.addEventListener("input", render);

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (saving) return;
    saving = true;
    cancelButton.disabled = image.disabled = remove.disabled = true;
    let uploadedPath = null;
    let saved = false;

    formError.hidden = true;
    saveButton.disabled = true;

    const resource = {
      name: fields.name.value.trim(),
      url: fields.url.value.trim(),
      category: fields.category.value.trim(),
      description: fields.description.value.trim() || null,
      sort_order: Number(fields.sort_order.value) || 0,
      is_visible: fields.is_visible.checked,
    };

    try {
      const url = new URL(resource.url);

      if (url.protocol !== "https:") {
        throw new Error(t("admin_retro_resources.invalid_url"));
      }

      resource.image_path = removeCover ? null : oldPath;
      const file = image.files[0];
      if (file) {
        validate(file);
        const path = `${crypto.randomUUID()}.${extensions[file.type]}`;
        const { error } = await bucket.upload(path, file, {
          contentType: file.type,
          upsert: false,
        });
        if (error) throw error;
        uploadedPath = path;
        resource.image_path = path;
      }
      if (editingId === null) {
        await addRetroResource(resource);
      } else {
        await updateRetroResource(editingId, resource);
      }

      saved = true;
      if (oldPath && oldPath !== resource.image_path) await cleanup(oldPath);
      dialog.close();
      await loadResources();
    } catch (error) {
      if (uploadedPath && !saved) await cleanup(uploadedPath);
      showError(
        formError,
        error.message || t("admin_retro_resources.error_saving"),
      );
    } finally {
      saving = false;
      cancelButton.disabled = image.disabled = remove.disabled = false;
      saveButton.disabled = false;
    }
  });

  await loadResources();
}
