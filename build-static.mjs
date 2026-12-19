import { cp, copyFile, mkdir } from "node:fs/promises";

await mkdir("dist", { recursive: true });
for (const file of ["index.html", "styles.css", "app.js", "shared.mjs", "scope-data.mjs", "verification.mjs", "domains.json",
  "map.css","map-model.mjs","scope-map.mjs","highlights.mjs","viewport.mjs","studio.mjs","calendar.mjs","guide.mjs"]) {
  await copyFile(file, "dist/" + file);
}

await cp("guide", "dist/guide", { recursive: true });
await cp("home", "dist/home", { recursive: true });
