import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { lstat, readFile, realpath } from "node:fs/promises";
import { isAbsolute, join, resolve } from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const vaultArgument = process.argv[2] ?? "";
const vault = vaultArgument ? resolve(vaultArgument) : "";

assert.ok(vault, "usage: npm run isolation:check -- <absolute Obsidian vault directory>");
assert.ok(isAbsolute(vaultArgument), "vault path must be absolute");

const { stdout: branchOutput } = await execFileAsync("git", ["branch", "--show-current"]);
assert.equal(branchOutput.trim(), "dev", "isolation check must run from the dev branch");

const pluginRoot = join(vault, ".obsidian", "plugins");
const devDir = join(pluginRoot, "infinite-board-dev");
const releaseDir = join(pluginRoot, "infinite-board");

for (const [label, directory] of [
  ["development", devDir],
  ["release", releaseDir]
]) {
  const entry = await lstat(directory);
  assert.equal(entry.isDirectory(), true, `${label} plugin path must be a directory`);
  assert.equal(entry.isSymbolicLink(), false, `${label} plugin directory must not be a symlink`);
}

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

const [devData, releaseData] = await Promise.all([
  realpath(join(devDir, "data.json")),
  realpath(join(releaseDir, "data.json"))
]);
assert.notEqual(devData, releaseData, "development and release plugins must not share data.json");

console.log(
  `✓ isolated dev=${devManifest.version} release=${releaseManifest.version}; only infinite-board-dev is enabled`
);
