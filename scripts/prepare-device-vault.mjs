import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { isAbsolute, join } from "node:path";
import { chromium } from "playwright";
import { loadTypescript } from "../tests/helpers/load-typescript.mjs";
import { requireBranch } from "./install-safety.mjs";

await requireBranch("dev");
const target = process.argv[2] ?? "";
assert.ok(isAbsolute(target), "usage: npm run test:prepare-device -- <absolute NEW test Vault directory>");
// This exclusive directory creation refuses all pre-existing user/test Vaults.
execFileSync(process.execPath, ["scripts/create-test-vault.mjs", target], { stdio: "pipe" });
const marker = join(target, "device-fixture.json");
await writeFile(marker, JSON.stringify({ format: "infinite-whiteboard-device-fixture", version: 1, complete: false }), { flag: "wx" });
const paths = ["Synthetic.board", "Synthetic.assets/sample.png"];
const remember = path => { paths.push(path); return join(target, path); };
await mkdir(join(target, "Performance Fixtures"));
await mkdir(join(target, "Fixture.assets"));
await copyFile("tests/fixtures/image-import-smoke.png", remember("Fixture.assets/sample.png"));
for (let version = 1; version <= 5; version++) await copyFile(`tests/fixtures/formats/v${version}.board`, remember(`Historical v${version}.board`));
const fixture = JSON.parse(await readFile("tests/fixtures/formats/v5.board", "utf8"));
await writeFile(remember("Protected - future schema.board"), JSON.stringify({ ...fixture, schemaVersion: 7 }), { flag: "wx" });
const damaged = structuredClone(fixture); damaged.elements[1].points[0].x = "damaged";
await writeFile(remember("Protected - invalid point.board"), JSON.stringify(damaged), { flag: "wx" });

const browser = await chromium.launch(process.env.UI_BROWSER === "chromium" ? { headless: true } : { channel: "chrome", headless: true });
try {
  const page = await browser.newPage();
  for (let index = 1; index <= 20; index++) {
    const data = await page.evaluate(index => {
      const canvas = document.createElement("canvas"); canvas.width = 3000; canvas.height = 2000;
      const context = canvas.getContext("2d");
      const background = context.createLinearGradient(0, 0, 3000, 2000);
      background.addColorStop(0, `hsl(${index * 17 % 360} 60% 75%)`); background.addColorStop(1, "#f8f8f8");
      context.fillStyle = background; context.fillRect(0, 0, 3000, 2000);
      for (let line = 0; line < 30; line++) {
        context.strokeStyle = `hsla(${line * 31 % 360} 60% 25% / .5)`;
        context.lineWidth = 6; context.beginPath(); context.moveTo(0, line * 70); context.lineTo(3000, 2000 - line * 55); context.stroke();
      }
      context.fillStyle = "#102040"; context.font = "bold 180px sans-serif";
      context.fillText(`SYNTHETIC ${String(index).padStart(2, "0")}`, 180, 350);
      context.font = "90px sans-serif"; context.fillText("3000 x 2000 - no user data", 180, 520);
      return canvas.toDataURL("image/png").split(",")[1];
    }, index);
    await writeFile(remember(`Performance Fixtures/image-${String(index).padStart(2, "0")}.png`), Buffer.from(data, "base64"), { flag: "wx" });
  }
} finally { await browser.close(); }

const { createLargeBoardFixture } = await loadTypescript("tests/fixtures/large-board.ts");
const { serializeBoard } = await loadTypescript("src/persistence/serialization.ts");
await writeFile(remember("Large - 1500 strokes 100000 points 20 images.board"), serializeBoard(createLargeBoardFixture()), { flag: "wx" });
await copyFile("docs/DEVICE_VAULT_README.md", remember("START HERE.md"));
await copyFile("docs/IPAD_TEST_RUN.md", remember("iPad 验收步骤.md"));
execFileSync("npm", ["run", "dev:install", "--", join(target, ".obsidian/plugins/infinite-board-dev")], { stdio: "pipe" });
paths.push(".obsidian/plugins/infinite-board-dev/main.js", ".obsidian/plugins/infinite-board-dev/styles.css", ".obsidian/plugins/infinite-board-dev/manifest.json", ".obsidian/community-plugins.json");
const files = await Promise.all(paths.map(async path => {
  const raw = await readFile(join(target, path));
  return { path, bytes: raw.length, sha256: createHash("sha256").update(raw).digest("hex") };
}));
const { RUNTIME_VERSION, BUILD_FINGERPRINT } = await loadTypescript("src/platform/runtime-integrity.ts");
await writeFile(marker, JSON.stringify({
  format: "infinite-whiteboard-device-fixture", version: 1, complete: true,
  generatedAt: new Date().toISOString(),
  sourceCommit: execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim(),
  workingTreeDirty: !!execFileSync("git", ["status", "--porcelain"], { encoding: "utf8" }).trim(),
  runtimeVersion: RUNTIME_VERSION, buildFingerprint: BUILD_FINGERPRINT,
  scale: { strokes: 1500, points: 100000, images: 20, imageWidth: 3000, imageHeight: 2000 }, files
}, null, 2));
console.log(`✓ prepared independent device test Vault: ${target}; 1500 strokes, 100000 points, 20 original-size synthetic images; plugin initially disabled`);
