import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import * as fs from "node:fs/promises";
import { basename, dirname, isAbsolute, join, resolve } from "node:path";
import { promisify } from "node:util";

export const ARTIFACT_NAMES = ["main.js", "styles.css", "manifest.json"];
const CHANNEL_IDS = ["infinite-board-dev", "infinite-board"];
const FILE_NAMES = [...ARTIFACT_NAMES, "data.json"];
const execFileAsync = promisify(execFile);

async function optionalStat(path) {
  try { return await fs.lstat(path); }
  catch (error) { if (error.code === "ENOENT") return null; throw error; }
}

export function digest(contents) {
  return contents === null ? "ABSENT" : createHash("sha256").update(contents).digest("hex");
}

export async function requireBranch(expected) {
  const { stdout } = await execFileAsync("git", ["branch", "--show-current"]);
  assert.equal(stdout.trim(), expected, `installation/check is only allowed from the ${expected} branch`);
}

/** Read-only preflight of both channels, including individual files and ancestors. */
export async function inspectInstallation(argument, channelId, requireTarget = false) {
  assert.ok(CHANNEL_IDS.includes(channelId), "unknown installation channel");
  assert.ok(isAbsolute(argument), "plugin target must be absolute");
  const target = resolve(argument);
  assert.equal(basename(target), channelId, "target plugin channel mismatch");
  const plugins = dirname(target);
  const config = dirname(plugins);
  const vault = dirname(config);
  assert.equal(basename(plugins), "plugins", "target must be inside .obsidian/plugins");
  assert.equal(basename(config), ".obsidian", "target must be inside .obsidian/plugins");
  for (const directory of [vault, config, plugins]) {
    const entry = await fs.lstat(directory);
    assert.equal(entry.isSymbolicLink(), false, `directory symlink rejected: ${directory}`);
    assert.equal(entry.isDirectory(), true, `directory unavailable: ${directory}`);
  }
  const identities = new Set();
  const files = new Map();
  for (const id of CHANNEL_IDS) {
    const directory = join(plugins, id);
    const entry = await optionalStat(directory);
    if (!entry) {
      assert.ok(!(requireTarget && id === channelId), "target plugin directory does not exist");
      continue;
    }
    assert.equal(entry.isSymbolicLink(), false, `plugin directory symlink rejected: ${directory}`);
    assert.equal(entry.isDirectory(), true, `plugin directory unavailable: ${directory}`);
    for (const name of FILE_NAMES) {
      const path = join(directory, name);
      const file = await optionalStat(path);
      if (!file) continue;
      assert.equal(file.isSymbolicLink(), false, `file symlink rejected: ${path}`);
      assert.equal(file.isFile(), true, `regular file required: ${path}`);
      assert.equal(file.nlink, 1, `shared hard link rejected: ${path}`);
      const identity = `${file.dev}:${file.ino}`;
      assert.equal(identities.has(identity), false, `shared file identity rejected: ${path}`);
      identities.add(identity);
      const contents = await fs.readFile(path);
      files.set(path, { identity, contents, mode: file.mode, hash: digest(contents) });
      if (name === "manifest.json") assert.equal(JSON.parse(contents.toString("utf8")).id, id, `installed manifest ID mismatch: ${path}`);
    }
  }
  return { target, plugins, files };
}

/** Stage complete artifacts, replace manifest last, and restore prior files on failure. */
export async function installArtifacts(target, channelId, artifacts, overrides = {}) {
  assert.deepEqual([...artifacts.keys()], ARTIFACT_NAMES, "supply exactly the three artifacts in manifest-last order");
  for (const [name, contents] of artifacts) assert.ok(contents.length > 0, `${name} is empty`);
  assert.equal(JSON.parse(artifacts.get("manifest.json").toString("utf8")).id, channelId, "source manifest channel mismatch");
  const before = await inspectInstallation(target, channelId);
  const io = { ...fs, ...overrides };
  const stage = await io.mkdtemp(join(before.plugins, `.${channelId}-install-`));
  const changed = [];
  let retainRecovery = false;
  try {
    for (const [name, contents] of artifacts) {
      const previous = before.files.get(join(target, name));
      await io.writeFile(join(stage, `new-${name}`), contents, { flag: "wx", mode: previous?.mode ?? 0o644 });
      if (previous) await io.writeFile(join(stage, `old-${name}`), previous.contents, { flag: "wx", mode: previous.mode });
      assert.equal(digest(await fs.readFile(join(stage, `new-${name}`))), digest(contents), "staged artifact verification failed");
    }
    const current = await inspectInstallation(target, channelId);
    for (const path of new Set([...before.files.keys(), ...current.files.keys()])) {
      assert.equal(current.files.get(path)?.identity, before.files.get(path)?.identity, `installation path changed: ${path}`);
      assert.equal(current.files.get(path)?.hash, before.files.get(path)?.hash, `installation content changed: ${path}`);
    }
    await io.mkdir(target, { recursive: true });
    for (const name of ARTIFACT_NAMES) {
      await io.rename(join(stage, `new-${name}`), join(target, name));
      changed.push(name);
    }
    const after = await inspectInstallation(target, channelId, true);
    for (const [name, contents] of artifacts) assert.equal(after.files.get(join(target, name))?.hash, digest(contents), `${name} hash mismatch`);
    for (const [path, file] of before.files) {
      if (!ARTIFACT_NAMES.some(name => path === join(target, name))) assert.equal(after.files.get(path)?.hash, file.hash, `protected file changed: ${path}`);
    }
    assert.equal(after.files.get(join(target, "data.json"))?.hash, before.files.get(join(target, "data.json"))?.hash, "data.json changed");
  } catch (error) {
    const failures = [];
    for (const name of changed.reverse()) {
      try {
        if (before.files.has(join(target, name))) await io.rename(join(stage, `old-${name}`), join(target, name));
        else await io.unlink(join(target, name));
      } catch (rollbackError) { failures.push(rollbackError); }
    }
    if (failures.length) {
      retainRecovery = true;
      throw new AggregateError([error, ...failures], `installation rollback failed; original artifacts retained in ${stage}`);
    }
    throw error;
  } finally {
    if (!retainRecovery) await io.rm(stage, { recursive: true, force: true });
  }
}
