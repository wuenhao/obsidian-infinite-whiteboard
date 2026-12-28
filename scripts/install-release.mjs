import { readFile } from "node:fs/promises";
import { ARTIFACT_NAMES, inspectInstallation, installArtifacts, requireBranch } from "./install-safety.mjs";

await requireBranch("public-release");
const target = process.argv[2] ?? "";
await inspectInstallation(target, "infinite-board", true);
const artifacts = new Map(await Promise.all(ARTIFACT_NAMES.map(async name => [name, await readFile(name)])));
await installArtifacts(target, "infinite-board", artifacts);
console.log(`✓ installed ${JSON.parse(artifacts.get("manifest.json")).version}; protected files unchanged`);
