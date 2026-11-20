import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { isAbsolute, join, resolve } from "node:path";
import { inspectInstallation, requireBranch } from "./install-safety.mjs";
const vaultArgument = process.argv[2] ?? "";
const vault = vaultArgument ? resolve(vaultArgument) : "";

assert.ok(vault, "usage: npm run isolation:check -- <absolute Obsidian vault directory>");
assert.ok(isAbsolute(vaultArgument), "vault path must be absolute");

await requireBranch("dev");

const pluginRoot = join(vault, ".obsidian", "plugins");
const devDir = join(pluginRoot, "infinite-board-dev");
const releaseDir = join(pluginRoot, "infinite-board");

await inspectInstallation(devDir, "infinite-board-dev", true);
await inspectInstallation(releaseDir, "infinite-board", true);

const [devManifest, releaseManifest, enabled] = await Promise.all([
  readFile(join(devDir, "manifest.json"), "utf8").then(JSON.parse),
  readFile(join(releaseDir, "manifest.json"), "utf8").then(JSON.parse),
  readFile(join(vault, ".obsidian", "community-plugins.json"), "utf8").then(JSON.parse)
]);

assert.equal(devManifest.id, "infinite-board-dev", "development plugin ID mismatch");
assert.equal(devManifest.name, "Infinite Whiteboard Dev", "development plugin name mismatch");
assert.equal(releaseManifest.id, "infinite-board", "release plugin ID mismatch");
assert.equal(releaseManifest.name, "Infinite Whiteboard", "release plugin name mismatch");
assert.ok(enabled.includes("infinite-board-dev"), "development plugin is not enabled");
assert.equal(enabled.includes("infinite-board"), false, "release plugin must remain disabled in the daily vault");

console.log(
  `✓ isolated dev=${devManifest.version} release=${releaseManifest.version}; only infinite-board-dev is enabled`
);
