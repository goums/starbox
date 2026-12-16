const commands = [
  ["focus", "F", "Focus selected unit", "M8 3H3v5m13-5h5v5M3 16v5h5m8 0h5v-5M12 7l5 5-5 5-5-5z"],
  ["base", "N", "Next base", "M3 9l7-4 7 4-7 4zM3 9v7l7 4 7-4V9m-7 4v7m9-16 3 3-3 3"],
  ["idle", "I", "Cycle idle units", "M14 4A9 9 0 1 0 21 15 8 8 0 0 1 14 4ZM18 3h4l-4 5h4"],
  ["home", "H", "Reset camera", "M3 8V3h5m8 0h5v5M3 16v5h5m8 0h5v-5M8 8l-5-5m13 5 5-5M8 16l-5 5m13-5 5 5"],
  ["refresh", "R", "Refresh fleet", "M20 10a8.1 8.1 0 0 0-14-3L3 10m0-6v6h6m-5 4a8.1 8.1 0 0 0 14 3l3-3m0 6v-6h-6"],
  ["stopped", "T", "Show stopped sandboxes", "M5 3h14l2 2v14l-2 2H5l-2-2V5zM9 9h6v6H9z"],
  ["feeds", "K", "Feeds", "M4 5a15 15 0 0 1 15 15M4 11a9 9 0 0 1 9 9M7 19a2 2 0 1 1-4 0 2 2 0 1 1 4 0"],
  ["mute", "M", "Mute voices", "M3 9h4l5-5v16l-5-5H3zM16 8a6 6 0 0 1 0 8M19 5a10 10 0 0 1 0 14"],
  ["help", "?", "Help & shortcuts", "M12 2a10 10 0 1 0 .01 0M8.8 9a3.2 3.2 0 1 1 5.4 2.3c-1.1 1-2.2 1.3-2.2 3M12 17.5v.2"],
] as const;

export function commandCard(onClear: () => void) {
  const grid = document.getElementById("commands")!;
  const help = document.getElementById("help") as HTMLDialogElement;
  const hotkeys = document.getElementById("hotkeys")!;
  for (const [id, key, label, path] of commands) {
    const button = document.createElement("button");
    button.id = `btn-${id}`;
    button.setAttribute("aria-label", label);
    button.setAttribute("aria-keyshortcuts", key);
    button.title = `${label} (${key})`;
    button.innerHTML = `<svg width="25" height="25" viewBox="0 0 24 24" fill="none" stroke="currentColor"
      stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${path}"/></svg>
      <kbd>${key}</kbd>${id === "stopped" ? "<small></small>" : ""}`;
    grid.append(button);
    const dt = document.createElement("dt"), dd = document.createElement("dd");
    dt.textContent = label; dd.textContent = key;
    hotkeys.append(dt, dd);
  }
  document.getElementById("btn-help")!.onclick = () => help.showModal();
  window.addEventListener("keydown", e => {
    if (e.altKey || e.metaKey || e.ctrlKey || e.repeat || document.querySelector("dialog[open],.overlay") ||
      (e.target instanceof HTMLElement && e.target.closest("input,textarea,select,[contenteditable=true]"))) return;
    if (e.key === "Escape") onClear();
    const match = commands.find(([, key]) => key === e.key.toUpperCase());
    if (match) {
      e.preventDefault(); document.getElementById(`btn-${match[0]}`)!.click();
    }
  });
}
