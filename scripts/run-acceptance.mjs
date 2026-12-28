import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { chromium, webkit } from "playwright";

const args = process.argv.slice(2);
const skipHost = args.includes("--skip-host");
const quick = args.includes("--quick");
const strict = args.includes("--strict");
const vaultFlagIdx = args.indexOf("--vault");
const vaultPath = vaultFlagIdx >= 0 ? args[vaultFlagIdx + 1] : null;

if (strict && (quick || skipHost)) {
  console.error("Error: --strict cannot be combined with --quick or --skip-host");
  process.exit(1);
}

const root = process.cwd();
const hasWebKit = fs.existsSync(webkit.executablePath());
const obsidianExe = process.env.OBSIDIAN_EXECUTABLE || "/Applications/Obsidian.app/Contents/MacOS/Obsidian";
const hasObsidian = fs.existsSync(obsidianExe);

function execOutput(cmd, cmdArgs) {
  const res = spawnSync(cmd, cmdArgs, { cwd: root, encoding: "utf8" });
  return res.status === 0 && !res.error ? res.stdout.trim() : "";
}

function execChecked(cmd, cmdArgs) {
  const res = spawnSync(cmd, cmdArgs, { cwd: root, encoding: "utf8" });
  return { ok: res.status === 0 && !res.error, stdout: (res.stdout ?? "").trim(), stderr: (res.stderr ?? "").trim() };
}

function sha256File(filePath) {
  if (!fs.existsSync(filePath)) return "missing";
  return createHash("sha256").update(fs.readFileSync(filePath)).digest("hex").toUpperCase();
}

function nowStamp() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

const results = [];
let perfSummary = null;
let pencilFreezeNote = "unknown";

function runStep(gate, label, command, cmdArgs, env = {}) {
  const start = performance.now();
  process.stdout.write(`\n[${gate}] ${label} ...\n`);
  const res = spawnSync(command, cmdArgs, {
    cwd: root,
    env: { ...process.env, ...env },
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"]
  });
  const ms = Math.round(performance.now() - start);
  const out = `${res.stdout ?? ""}${res.stderr ?? ""}`;
  if (out) {
    const lines = out.trim().split("\n");
    const perfLine = lines.find((l) => l.startsWith("PERF_BUDGET_SUMMARY "));
    if (perfLine) {
      try { perfSummary = JSON.parse(perfLine.slice("PERF_BUDGET_SUMMARY ".length)); } catch {}
    }
    const freezeLine = lines.find((l) => l.includes("Pencil freeze"));
    if (freezeLine) pencilFreezeNote = freezeLine.trim();
    if (res.status !== 0) process.stdout.write(out + "\n");
    else {
      const tail = lines.slice(-6).join("\n");
      process.stdout.write(tail + "\n");
    }
  }
  const status = res.status === 0 ? "PASS" : "FAIL";
  results.push({ gate, label, status, durationMs: ms, detail: res.status === 0 ? "ok" : `exit ${res.status}` });
  return res.status === 0;
}

function recordSkip(gate, label, reason) {
  process.stdout.write(`\n[${gate}] ${label} ... SKIPPED (${reason})\n`);
  results.push({ gate, label, status: "SKIPPED", durationMs: 0, detail: reason });
}

// Gate 1: Core, Types, Build, Pencil Freeze & Zero Circular Imports
const g1Build = runStep("Gate 1", "Core tests + TypeScript + esbuild + release:check", "npm", ["run", "check"]);
const circularCheck = execOutput("grep", ["-rn", 'from ".*main"', "src/"]);
results.push({
  gate: "Gate 1",
  label: "Zero circular imports into main.ts",
  status: circularCheck === "" ? "PASS" : "FAIL",
  durationMs: 0,
  detail: circularCheck === "" ? "0 imports" : circularCheck.split("\n")[0]
});
if (circularCheck !== "") process.stdout.write(`\n[Gate 1] Circular imports detected:\n${circularCheck}\n`);

runStep("Gate 1", "UI spec static contract (tokens, mobile perf, review hygiene)", "npm", ["run", "test:ui-spec"]);

if (vaultPath) {
  runStep("Gate 1", "Dev/Release channel isolation check", "npm", ["run", "isolation:check", "--", vaultPath]);
} else if (strict) {
  results.push({
    gate: "Gate 1",
    label: "Dev/Release channel isolation check (--strict requires --vault)",
    status: "FAIL",
    durationMs: 0,
    detail: "missing --vault <abs-path>"
  });
}

// Gate 2: Render Pixel Compatibility
runStep("Gate 2", "Render pixel compatibility (Chrome)", "npm", ["run", "test:render"]);
if (hasWebKit) {
  runStep("Gate 2", "Render pixel compatibility (WebKit)", "npm", ["run", "test:render"], { UI_BROWSER: "webkit" });
} else {
  recordSkip("Gate 2", "Render pixel compatibility (WebKit)", "run 'npx playwright install webkit' once to enable Safari/iPadOS WebKit check");
}

// Gate 3: Cross-Form-Factor UI Regression
runStep("Gate 3", "UI regression: tablet / desktop / phone (Chrome)", "npm", ["run", "test:ui"]);
if (hasWebKit) {
  runStep("Gate 3", "UI regression: tablet / desktop / phone (WebKit)", "npm", ["run", "test:ui"], { UI_BROWSER: "webkit" });
} else {
  recordSkip("Gate 3", "UI regression: tablet / desktop / phone (WebKit)", "run 'npx playwright install webkit' once to enable Safari/iPadOS WebKit check");
}

// Gate 4: Feature & Light/Dark HMI E2E
runStep("Gate 4", "Feature & Light/Dark HMI acceptance (Chrome)", "node", ["scripts/check-acceptance-features.mjs"]);
if (hasWebKit) {
  runStep("Gate 4", "Feature & Light/Dark HMI acceptance (WebKit)", "node", ["scripts/check-acceptance-features.mjs"], { UI_BROWSER: "webkit" });
} else {
  recordSkip("Gate 4", "Feature & Light/Dark HMI acceptance (WebKit)", "run 'npx playwright install webkit' once to enable Safari/iPadOS WebKit check");
}
runStep("Gate 4", "IndexedDB crash recovery E2E (Chrome)", "node", ["scripts/check-indexeddb-recovery.mjs"]);
if (hasWebKit) {
  runStep("Gate 4", "IndexedDB crash recovery E2E (WebKit)", "node", ["scripts/check-indexeddb-recovery.mjs"], { UI_BROWSER: "webkit" });
} else {
  recordSkip("Gate 4", "IndexedDB crash recovery E2E (WebKit)", "run 'npx playwright install webkit' once to enable Safari/iPadOS WebKit check");
}

// Gate 5: Performance & Bundle Budget Gate
runStep("Gate 5", "Performance & bundle budget gate (100k pts / 7.24 MB)", "node", ["scripts/check-perf-budget.mjs"]);

// Gate 6: Real Isolated macOS Obsidian Host E2E
if (skipHost || quick) {
  recordSkip("Gate 6", "Real isolated macOS Obsidian host E2E", quick ? "--quick specified" : "--skip-host specified");
} else if (!hasObsidian) {
  recordSkip("Gate 6", "Real isolated macOS Obsidian host E2E", `Obsidian executable not found at ${obsidianExe}`);
} else {
  runStep("Gate 6", "Real isolated macOS Obsidian host E2E (welcome v2 upgrade)", "node", ["scripts/check-obsidian-host.mjs"], { OBSIDIAN_CHECK_WELCOME: "upgrade" });
}

// Gather metadata & generate report
const manifest = JSON.parse(fs.readFileSync(path.join(root, "manifest.json"), "utf8"));
const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
const branch = execOutput("git", ["rev-parse", "--abbrev-ref", "HEAD"]) || "unknown";
const commit = execOutput("git", ["rev-parse", "--short", "HEAD"]) || "unknown";
const gitStatusRes = execChecked("git", ["status", "--porcelain"]);
const dirtyCount = gitStatusRes.ok ? gitStatusRes.stdout.split("\n").filter(Boolean).length : -1;
if (strict) {
  results.push({
    gate: "Gate 1",
    label: "Clean git working tree (--strict)",
    status: gitStatusRes.ok && dirtyCount === 0 ? "PASS" : "FAIL",
    durationMs: 0,
    detail: !gitStatusRes.ok ? "git status failed" : dirtyCount === 0 ? "clean" : `${dirtyCount} dirty files`
  });
  results.push({
    gate: "Gate 1",
    label: "manifest.json / package.json version match (--strict)",
    status: manifest.version === pkg.version ? "PASS" : "FAIL",
    durationMs: 0,
    detail: manifest.version === pkg.version ? manifest.version : `${manifest.version} !== ${pkg.version}`
  });
}
const mainSha = sha256File(path.join(root, "main.js"));
const failed = results.filter((r) => r.status === "FAIL");
const skipped = results.filter((r) => r.status === "SKIPPED");
const passed = results.filter((r) => r.status === "PASS");
const strictBlockedBySkip = strict && skipped.length > 0;
const overallPass = g1Build && failed.length === 0 && !strictBlockedBySkip;

const reportDir = path.join(root, "acceptance-reports");
fs.mkdirSync(reportDir, { recursive: true });
const stamp = nowStamp();
const reportPath = path.join(reportDir, `acceptance-${stamp}.md`);

const tableRows = results.map((r) => `| ${r.gate} | ${r.label} | **${r.status}** | ${r.durationMs} ms | ${r.detail} |`).join("\n");
const perfBlock = perfSummary
  ? [
      `- **Scale**: ${perfSummary.scale.elements} elements / ${perfSummary.scale.points} points (${(perfSummary.scale.serializedBytes / 1024 / 1024).toFixed(2)} MiB)`,
      `- **parseMs**: ${perfSummary.mediansMs.parseMs} ms (budget ≤ ${perfSummary.budgets.parseMs} ms)`,
      `- **serializeWarmMs**: ${perfSummary.mediansMs.serializeWarmMs} ms (budget ≤ ${perfSummary.budgets.serializeWarmMs} ms)`,
      `- **serializeMutatedMs**: ${perfSummary.mediansMs.serializeMutatedMs} ms (budget ≤ ${perfSummary.budgets.serializeWarmMs} ms)`,
      `- **indexMs**: ${perfSummary.mediansMs.indexMs} ms (budget ≤ ${perfSummary.budgets.indexMs} ms)`,
      `- **queryMs**: ${perfSummary.mediansMs.queryMs} ms (budget ≤ ${perfSummary.budgets.queryMs} ms)`,
      `- **main.js**: ${(perfSummary.mainJsBytes / 1024 / 1024).toFixed(2)} MiB (budget ≤ ${(perfSummary.budgets.mainJsBytes / 1024 / 1024).toFixed(2)} MiB)`
    ].join("\n")
  : "- Performance summary unavailable.";

const report = `# Release Acceptance Report (${stamp})

## Build Fingerprint
- **Mode**: \`${strict ? "strict-release" : (quick ? "quick" : "dev")}\`
- **Plugin version**: \`${manifest.version}\`
- **Branch / Commit**: \`${branch}\` @ \`${commit}\` (dirty files: ${dirtyCount})
- **main.js SHA-256**: \`${mainSha}\`
- **Pencil Freeze**: ${pencilFreezeNote}
- **Overall**: ${overallPass ? "**PASS**" : "**FAIL**"} (${passed.length} passed, ${failed.length} failed, ${skipped.length} skipped${strictBlockedBySkip ? " — strict mode rejects skipped gates" : ""})

## Gate Results

| Gate | Check | Status | Duration | Detail |
| --- | --- | --- | ---: | --- |
${tableRows}

## Performance & Bundle Budget
${perfBlock}

## Remaining 2-Minute Physical-Only Device Checklist
*(Automated suites cover logic, rendering pixels, UI layout, features, perf budgets, and real macOS Obsidian host lifecycle. Only physical hardware/cloud behaviors remain below.)*

- [ ] **iPad Apple Pencil** (30s): Continuous writing, palm rejection, Hold-to-Shape snap, and paper switcher in BoardMenuPanel.
- [ ] **iPad System Paste** (20s): Long-press canvas to paste an image via iPadOS native paste flow.
- [ ] **Obsidian Sync Round-Trip** (40s): Save on Mac/iPad → wait for Sync → open on another device and verify elements & images intact.
- [ ] **Windows Export & Path Check** (30s): Open a board on Windows and run PNG/PDF export once.
`;

fs.writeFileSync(reportPath, report, "utf8");

console.log("\n========================================");
console.log(`ACCEPTANCE ${overallPass ? "PASSED" : "FAILED"}: ${passed.length} passed, ${failed.length} failed, ${skipped.length} skipped${strictBlockedBySkip ? " (strict mode forbids SKIPPED)" : ""}`);
console.log(`Report: ${reportPath}`);
console.log("========================================");

if (!overallPass) process.exit(1);
