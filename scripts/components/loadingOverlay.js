let overlay = null;
let lockedElements = [];
let previousFocus = null;

export function showLoadingOverlay() {
  if (overlay) return;

  const original = document.getElementById("app-loading-overlay");

  if (!original) return;

  previousFocus = document.activeElement;

  overlay = document.createElement("div");
  overlay.id = "action-loading-overlay";
  overlay.setAttribute("role", "status");
  overlay.setAttribute("aria-live", "polite");
  overlay.tabIndex = -1;

  const indicator = original.querySelector(".loading-indicator");

  if (indicator) {
    overlay.appendChild(indicator.cloneNode(true));
  } else {
    overlay.textContent = "Loading...";
  }

  document.body.appendChild(overlay);

  // Block interaction with the underlying application
  lockedElements = Array.from(document.body.children).filter(
    (element) =>
      element !== overlay &&
      !element.inert &&
      !["SCRIPT", "STYLE", "LINK"].includes(element.tagName),
  );

  lockedElements.forEach((element) => {
    element.inert = true;
  });

  overlay.focus({ preventScroll: true });
}

export function hideLoadingOverlay() {
  if (!overlay) return;

  overlay.remove();
  overlay = null;

  lockedElements.forEach((element) => {
    element.inert = false;
  });

  lockedElements = [];

  if (previousFocus?.isConnected) {
    previousFocus.focus({ preventScroll: true });
  }

  previousFocus = null;
}
