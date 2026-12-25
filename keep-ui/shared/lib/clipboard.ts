export async function copyTextToClipboard(text: string): Promise<void> {
  const value = (text || "").trim();
  if (!value) {
    throw new Error("Nothing to copy");
  }

  if (
    typeof navigator !== "undefined" &&
    navigator.clipboard &&
    typeof window !== "undefined" &&
    window.isSecureContext
  ) {
    try {
      await navigator.clipboard.writeText(value);
      return;
    } catch {
      // Fall through to legacy copy for HTTP / denied permission.
    }
  }

  // Mount inside an open HeadlessUI Dialog when present so FocusTrap doesn't bounce focus away.
  const active = document.activeElement as HTMLElement | null;
  const dialogHost =
    (active?.closest?.('[role="dialog"]') as HTMLElement | null) ||
    (document.querySelector('[role="dialog"]') as HTMLElement | null) ||
    document.body;

  const textarea = document.createElement("textarea");
  textarea.value = value;
  textarea.setAttribute("readonly", "");
  textarea.style.position = "fixed";
  textarea.style.top = "0";
  textarea.style.left = "0";
  textarea.style.width = "1px";
  textarea.style.height = "1px";
  textarea.style.padding = "0";
  textarea.style.border = "none";
  textarea.style.outline = "none";
  textarea.style.boxShadow = "none";
  textarea.style.background = "transparent";
  textarea.style.opacity = "0";
  dialogHost.appendChild(textarea);

  let ok = false;
  try {
    textarea.focus({ preventScroll: true });
    textarea.select();
    textarea.setSelectionRange(0, textarea.value.length);
    ok = document.execCommand("copy");
  } finally {
    dialogHost.removeChild(textarea);
    if (active && typeof active.focus === "function") {
      try {
        active.focus({ preventScroll: true });
      } catch {
        // Ignore focus restore errors.
      }
    }
  }
  if (!ok) {
    throw new Error("Clipboard copy is unavailable in this browser context");
  }
}
