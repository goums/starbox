import { readFileSync } from "node:fs";

/** Minimal .env parser: KEY=value, optional quotes, # comments, `export ` prefix. No expansion. */
export function parseEnv(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const m = line.match(/^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
    if (!m) continue;
    let v = m[2];
    const q = v[0];
    if ((q === '"' || q === "'") && v.lastIndexOf(q) > 0) v = v.slice(1, v.lastIndexOf(q));
    else v = v.replace(/\s+#.*$/, "");
    out[m[1]] = v.trim();
  }
  return out;
}

export function loadEnvFile(path: string): Record<string, string> | undefined {
  try { return parseEnv(readFileSync(path, "utf8")); } catch { return undefined; }
}
