import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import * as fs from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

// All mutations are confined to this freshly created synthetic Vault.
const root = await fs.mkdtemp(join(tmpdir(), "infinite-board-install-test-"));
const sourceManifest = JSON.parse(await fs.readFile("manifest.json", "utf8"));
const currentBranch = execFileSync("git", ["branch", "--show-current"], { encoding: "utf8" }).trim();
const artifactNames = ["main.js", "styles.css", "manifest.json"];
let sequence = 0;

async function fixture() {
  const vault = join(root, String(++sequence));
  const plugins = join(vault, ".obsidian", "plugins");
  const dev = join(plugins, "infinite-board-dev");
  const release = join(plugins, "infinite-board");
  await fs.mkdir(dev, { recursive: true });
  await fs.mkdir(release);
  for (const [directory, id, name] of [[dev, "infinite-board-dev", "Infinite Whiteboard Dev"], [release, "infinite-board", "Infinite Whiteboard"]]) {
    await fs.writeFile(join(directory, "main.js"), `original-${id}`);
    await fs.writeFile(join(directory, "styles.css"), `style-${id}`);
    await fs.writeFile(join(directory, "manifest.json"), JSON.stringify({ ...sourceManifest, id, name }));
    await fs.writeFile(join(directory, "data.json"), `{"private":"${id}"}`);
  }
  await fs.writeFile(join(vault, ".obsidian", "community-plugins.json"), '["infinite-board-dev"]');
  return { vault, plugins, dev, release };
}

async function snapshot(directory) {
  return Promise.all([...artifactNames, "data.json"].map(async name => {
    try { return createHash("sha256").update(await fs.readFile(join(directory, name))).digest("hex"); }
    catch (error) { if (error.code === "ENOENT") return null; throw error; }
  }));
}

function run(script, args) {
  try { execFileSync(process.execPath, [script, ...args], { stdio: "pipe" }); return null; }
  catch (error) { return error; }
}

try {
  {
    const path = join(root, "synthetic-vault");
    assert.equal(run("scripts/create-test-vault.mjs", [path]), null);
    const board = await fs.readFile(join(path, "Synthetic.board"), "utf8");
    assert.equal(JSON.parse(board).elements.length, 2);
    assert.ok(run("scripts/create-test-vault.mjs", [path]), "test Vault creation must reject an existing directory");
    assert.equal(await fs.readFile(join(path, "Synthetic.board"), "utf8"), board);
    console.log("✓ synthetic test Vault creation refuses existing targets without changing them");
  }
  {
    const { dev, release, vault } = await fixture();
    await fs.unlink(join(dev, "main.js"));
    await fs.symlink(join(release, "main.js"), join(dev, "main.js"));
    const before = await snapshot(release);
    assert.ok(run("scripts/install-dev.mjs", [dev]), "development installer must reject a linked artifact before writing");
    assert.deepEqual(await snapshot(release), before);
    assert.ok(run("scripts/check-dev-isolation.mjs", [vault]), "isolation checker must reject a linked artifact");
    console.log("✓ linked development artifact cannot overwrite a simulated release");
  }
  const { inspectInstallation, installArtifacts } = await import("./install-safety.mjs");
  for (const name of [...artifactNames, "data.json"]) {
    const { dev, release } = await fixture();
    await fs.unlink(join(dev, name));
    await fs.link(join(release, name), join(dev, name));
    const before = await snapshot(release);
    await assert.rejects(inspectInstallation(dev, "infinite-board-dev"), /link/);
    assert.deepEqual(await snapshot(release), before);
  }
  console.log("✓ every shared artifact and settings hard link is rejected");
  {
    const { dev, release } = await fixture();
    await fs.rm(dev, { recursive: true });
    await fs.symlink(release, dev);
    await assert.rejects(inspectInstallation(dev, "infinite-board-dev"), /link/);
    await assert.rejects(inspectInstallation("relative/.obsidian/plugins/infinite-board-dev", "infinite-board-dev"), /absolute/);
    await assert.rejects(inspectInstallation(release, "infinite-board-dev"), /target/);
    console.log("✓ directory aliases, relative paths and wrong channel targets are rejected");
  }
  {
    const { dev, plugins } = await fixture();
    await fs.rename(plugins, `${plugins}-real`);
    await fs.symlink(`${plugins}-real`, plugins);
    await assert.rejects(inspectInstallation(dev, "infinite-board-dev"), /link/);
    console.log("✓ a linked plugins parent is rejected");
  }
  {
    const { dev, release } = await fixture();
    const before = await snapshot(dev);
    const releaseBefore = await snapshot(release);
    let renames = 0;
    const artifacts = new Map(artifactNames.map(name => [name, Buffer.from(name === "manifest.json"
      ? JSON.stringify({ ...sourceManifest, id: "infinite-board-dev", name: "Infinite Whiteboard Dev" }) : `new-${name}`)]));
    await assert.rejects(installArtifacts(dev, "infinite-board-dev", artifacts, {
      async rename(from, to) {
        if (++renames === 2) throw new Error("injected second-file failure");
        return fs.rename(from, to);
      }
    }), /injected/);
    assert.deepEqual(await snapshot(dev), before);
    assert.deepEqual(await snapshot(release), releaseBefore);
    console.log("✓ a partial commit restores all previous artifacts and preserves both settings");
  }
  if (currentBranch === "dev") {
    {
      const { dev, release, vault } = await fixture();
      const releaseBefore = await snapshot(release);
      const dataBefore = await fs.readFile(join(dev, "data.json"), "utf8");
      assert.equal(run("scripts/install-dev.mjs", [dev]), null);
      assert.equal(JSON.parse(await fs.readFile(join(dev, "manifest.json"), "utf8")).id, "infinite-board-dev");
      assert.equal(await fs.readFile(join(dev, "data.json"), "utf8"), dataBefore);
      assert.deepEqual(await snapshot(release), releaseBefore);
      assert.equal(run("scripts/check-dev-isolation.mjs", [vault]), null);
      assert.ok(run("scripts/install-release.mjs", [release]), "release installation must refuse the dev branch");
      assert.deepEqual(await snapshot(release), releaseBefore);
      console.log("✓ normal development installation and isolation pass; release writes are branch-gated");
    }
    {
      const { dev, release } = await fixture();
      await fs.rm(dev, { recursive: true });
      const releaseBefore = await snapshot(release);
      assert.equal(run("scripts/install-dev.mjs", [dev]), null);
      assert.equal(await fs.stat(join(dev, "main.js")).then(s => s.isFile()), true);
      await assert.rejects(fs.stat(join(dev, "data.json")), { code: "ENOENT" });
      assert.deepEqual(await snapshot(release), releaseBefore);
      console.log("✓ first development installation leaves settings absent and release unchanged");
    }
  } else if (currentBranch === "public-release") {
    const { dev, release, vault } = await fixture();
    const devBefore = await snapshot(dev);
    const dataBefore = await fs.readFile(join(release, "data.json"), "utf8");
    assert.ok(run("scripts/install-dev.mjs", [dev]), "development installation must refuse the public-release branch");
    assert.ok(run("scripts/check-dev-isolation.mjs", [vault]), "dev isolation check must refuse the public-release branch");
    assert.equal(run("scripts/install-release.mjs", [release]), null);
    assert.equal(JSON.parse(await fs.readFile(join(release, "manifest.json"), "utf8")).id, "infinite-board");
    assert.equal(await fs.readFile(join(release, "data.json"), "utf8"), dataBefore);
    assert.deepEqual(await snapshot(dev), devBefore);
    console.log("✓ public-release installation passes and preserves settings; dev writes are branch-gated");
  } else {
    const { dev, release } = await fixture();
    const devBefore = await snapshot(dev);
    const releaseBefore = await snapshot(release);
    assert.ok(run("scripts/install-dev.mjs", [dev]), "development installation must refuse detached HEAD / other branches");
    assert.ok(run("scripts/install-release.mjs", [release]), "release installation must refuse detached HEAD / other branches");
    assert.deepEqual(await snapshot(dev), devBefore);
    assert.deepEqual(await snapshot(release), releaseBefore);
    console.log(`✓ branch gate refuses both installers on ${currentBranch || "detached HEAD"} without touching either channel`);
  }
} finally {
  await fs.rm(root, { recursive: true, force: true });
}
