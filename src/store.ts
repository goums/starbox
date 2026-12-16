export function purgeLegacySettings() {
  try { localStorage.removeItem("sandbox-rts:v1"); } catch {}
  try { sessionStorage.removeItem("sandbox-rts:oauth"); } catch {}
}
