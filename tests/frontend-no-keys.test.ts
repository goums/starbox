import { test } from "node:test";
import assert from "node:assert/strict";
import { build } from "vite";

test("main.ts and its entire production import graph contain no provider clients or authorization headers", async () => {
  const seen = new Set<string>();
  const bundle = await build({
    configFile: false, logLevel: "silent",
    plugins: [{ name: "record-import-graph", moduleParsed(module) { seen.add(module.id); } }],
    build: { write: false, rollupOptions: { input: "src/main.ts" } },
  });
  const graph = [...seen].map(id => id.replaceAll("\\", "/")).join("\n");
  assert.match(graph, /\/src\/main\.ts/);
  assert.match(graph, /\/src\/feed\.ts/);
  assert.doesNotMatch(graph, /\/(?:src\/(?:adapters\/|(?:net|oauth|envVars)\.ts)|server\/)/);
  for (const output of [bundle].flat()) {
    assert.ok("output" in output);
    for (const file of output.output) {
      if (file.type === "chunk") assert.doesNotMatch(file.code, /\bAuthorization\b|x-api-key|Bearer /i);
    }
  }
});
