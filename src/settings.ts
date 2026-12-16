const STORAGE = "starbox:settings";

export interface Settings { skirmishes: boolean }

export function loadSettings(storage: Pick<Storage, "getItem"> | undefined = globalThis.localStorage): Settings {
  try {
    const saved = JSON.parse(storage?.getItem(STORAGE) ?? "null");
    if (saved && typeof saved.skirmishes === "boolean") return { skirmishes: saved.skirmishes };
  } catch {}
  return { skirmishes: true };
}

export function saveSettings(settings: Settings, storage: Pick<Storage, "setItem"> | undefined = globalThis.localStorage) {
  try { storage?.setItem(STORAGE, JSON.stringify({ skirmishes: settings.skirmishes })); } catch {}
}

export function settingsDialog(options: {
  settings: Settings;
  onChange: () => void;
  onSkirmish: () => string | undefined;
  onStop: () => string | undefined;
}) {
  const dialog = document.createElement("dialog");
  dialog.id = "settings";
  dialog.setAttribute("aria-labelledby", "settings-title");
  dialog.innerHTML = `<form method="dialog"><button aria-label="Close settings">×</button></form>
    <h2 id="settings-title">Settings</h2>
    <div class="setting"><label><input type="checkbox" id="set-skirmishes"> Faction skirmishes</label>
      <p>Neighbouring factions skirmish every 20 to 40 seconds, and a ship takes down a sandbox when it stops. Nothing changes in the fleet. Sounds follow the mute button.</p></div>
    <h3>Try it</h3>
    <div class="setting-actions"><button id="set-fight">Start a skirmish</button><button id="set-stop">Stop a demo sandbox</button></div>
    <div role="status"></div>`;
  document.body.append(dialog);
  const toggle = dialog.querySelector<HTMLInputElement>("#set-skirmishes")!;
  const status = dialog.querySelector<HTMLElement>("[role=status]")!;
  toggle.checked = options.settings.skirmishes;
  toggle.onchange = () => { options.settings.skirmishes = toggle.checked; saveSettings(options.settings); options.onChange(); };
  dialog.querySelector<HTMLButtonElement>("#set-fight")!.onclick = () => { status.textContent = options.onSkirmish() ?? ""; };
  dialog.querySelector<HTMLButtonElement>("#set-stop")!.onclick = () => { status.textContent = options.onStop() ?? ""; };
  return {
    open() { toggle.checked = options.settings.skirmishes; status.textContent = ""; dialog.showModal(); },
  };
}
