import { readFile } from "node:fs/promises";
import { ARTIFACT_NAMES, installArtifacts, requireBranch } from "./install-safety.mjs";

await requireBranch("dev");
const target = process.argv[2] ?? "";
const manifest = JSON.parse(await readFile("manifest.json", "utf8"));
const devManifest = { ...manifest, id: "infinite-board-dev", name: "Infinite Whiteboard Dev" };
const artifacts = new Map(await Promise.all(ARTIFACT_NAMES.map(async name => [
  name, name === "manifest.json" ? Buffer.from(`${JSON.stringify(devManifest, null, 2)}\n`) : await readFile(name)
])));
await installArtifacts(target, devManifest.id, artifacts);
console.log(`✓ installed ${manifest.version} as infinite-board-dev; protected files unchanged`);
