import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";

const args = new Set(process.argv.slice(2));
const fresh = args.has("--fresh");
const verbose = args.has("--verbose");

const repoRoot = process.cwd();
const manifestPath = path.join(repoRoot, "manifest.json");
if (!existsSync(manifestPath)) {
  console.error(`ERROR: manifest.json not found in ${repoRoot}`);
  process.exit(2);
}

const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
const pluginVersion = String(manifest.version ?? "unknown");
const minAppVersion = String(manifest.minAppVersion ?? "unknown");

const runnerDir = path.join(os.tmpdir(), "ib-obsidian-official-eslint");
const pluginMarker = path.join(runnerDir, "node_modules", "eslint-plugin-obsidianmd");
const eslintBin = path.join(
  runnerDir,
  "node_modules",
  ".bin",
  process.platform === "win32" ? "eslint.cmd" : "eslint"
);
const configPath = path.join(runnerDir, "eslint.config.mjs");

if (fresh && existsSync(runnerDir)) {
  console.log(`Cleaning isolated ESLint runner cache: ${runnerDir}`);
  rmSync(runnerDir, { recursive: true, force: true });
}

if (!existsSync(pluginMarker) || !existsSync(eslintBin)) {
  console.log(`Installing official eslint-plugin-obsidianmd runner in ${runnerDir}...`);
  mkdirSync(runnerDir, { recursive: true });
  writeFileSync(
    path.join(runnerDir, "package.json"),
    JSON.stringify({ private: true, type: "module" }, null, 2) + "\n",
    "utf8"
  );
  const npmCmd = process.platform === "win32" ? "npm.cmd" : "npm";
  const installResult = spawnSync(
    npmCmd,
    ["install", "--no-audit", "--no-fund", "eslint", "eslint-plugin-obsidianmd", "typescript-eslint", "typescript"],
    {
      cwd: runnerDir,
      stdio: "inherit"
    }
  );
  if (installResult.error) {
    console.error(`ERROR: Failed to launch npm: ${installResult.error.message}`);
    process.exit(2);
  }
  if (installResult.status !== 0) {
    console.error(`ERROR: Failed to install eslint-plugin-obsidianmd (exit code ${installResult.status ?? "unknown"})`);
    process.exit(2);
  }
}

const eslintConfigSource = [
  'import tseslint from "typescript-eslint";',
  'import obsidianmd from "eslint-plugin-obsidianmd";',
  "",
  "export default [",
  "  ...tseslint.configs.recommendedTypeChecked,",
  "  ...obsidianmd.configs.recommended,",
  "  {",
  "    languageOptions: {",
  "      parserOptions: {",
  "        projectService: true,",
  `        tsconfigRootDir: ${JSON.stringify(repoRoot)}`,
  "      }",
  "    }",
  "  }",
  "];",
  ""
].join("\n");

writeFileSync(configPath, eslintConfigSource, "utf8");

console.log(`Running official eslint-plugin-obsidianmd scan for v${pluginVersion} (minAppVersion: ${minAppVersion})...`);
const lintResult = spawnSync(
  eslintBin,
  ["--no-config-lookup", "-c", configPath, "--format", "json", "main.ts", "src"],
  {
    cwd: repoRoot,
    encoding: "utf8",
    maxBuffer: 32 * 1024 * 1024
  }
);

if (lintResult.error) {
  console.error(`ERROR: Failed to run eslint: ${lintResult.error.message}`);
  process.exit(2);
}

if (lintResult.status !== 0 && lintResult.status !== 1) {
  if (lintResult.stderr) console.error(lintResult.stderr.trim());
  if (lintResult.stdout) console.error(lintResult.stdout.trim());
  console.error(`ERROR: eslint exited abnormally with status ${lintResult.status ?? "unknown"}`);
  process.exit(2);
}

let files;
try {
  files = JSON.parse(lintResult.stdout || "[]");
} catch (error) {
  if (lintResult.stderr) console.error(lintResult.stderr.trim());
  console.error(`ERROR: Failed to parse eslint JSON output: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(2);
}

const obsidianmdErrors = [];
const obsidianmdWarnings = [];
const otherErrors = [];
const otherWarnings = [];
const fatalErrors = [];

for (const fileResult of files) {
  const relPath = path.relative(repoRoot, fileResult.filePath || "");
  for (const msg of fileResult.messages || []) {
    const entry = {
      relPath,
      line: msg.line ?? 0,
      column: msg.column ?? 0,
      ruleId: msg.ruleId ?? "(parse)",
      message: msg.message ?? ""
    };
    if (msg.fatal === true) {
      fatalErrors.push(entry);
      continue;
    }
    const isObsidianRule = typeof msg.ruleId === "string" && msg.ruleId.startsWith("obsidianmd/");
    if (isObsidianRule) {
      if (msg.severity === 2) {
        obsidianmdErrors.push(entry);
      } else {
        obsidianmdWarnings.push(entry);
      }
    } else if (msg.severity === 2) {
      otherErrors.push(entry);
    } else {
      otherWarnings.push(entry);
    }
  }
}

function summarizeByRule(entries) {
  const counts = new Map();
  for (const entry of entries) {
    counts.set(entry.ruleId, (counts.get(entry.ruleId) ?? 0) + 1);
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

function formatEntry(entry) {
  return `  ${entry.relPath}:${entry.line}:${entry.column} [${entry.ruleId}] ${entry.message}`;
}

console.log(`Scanned ${files.length} files (v${pluginVersion}, minAppVersion: ${minAppVersion})`);
console.log(`- obsidianmd/* Errors (Risks - HARD GATE): ${obsidianmdErrors.length}`);
console.log(`- obsidianmd/* Warnings (Caution): ${obsidianmdWarnings.length}`);
console.log(`- Other ESLint (@typescript-eslint / core): ${otherErrors.length} errors, ${otherWarnings.length} warnings`);
if (fatalErrors.length > 0) {
  console.log(`- Fatal parse errors: ${fatalErrors.length}`);
}

const obsWarnBreakdown = summarizeByRule(obsidianmdWarnings);
if (obsWarnBreakdown.length > 0) {
  console.log("  Top obsidianmd/* warnings:");
  for (const [ruleId, count] of obsWarnBreakdown.slice(0, 10)) {
    console.log(`    ${count}x ${ruleId}`);
  }
}

if (verbose) {
  if (obsidianmdWarnings.length > 0) {
    console.log("\nobsidianmd/* warning details:");
    for (const entry of obsidianmdWarnings) {
      console.log(formatEntry(entry));
    }
  }
  if (otherErrors.length > 0 || otherWarnings.length > 0) {
    const otherBreakdown = summarizeByRule([...otherErrors, ...otherWarnings]);
    console.log("\nTop other ESLint rules:");
    for (const [ruleId, count] of otherBreakdown.slice(0, 10)) {
      console.log(`  ${count}x ${ruleId}`);
    }
  }
}

if (fatalErrors.length > 0) {
  console.error("\nFatal parse errors:");
  for (const entry of fatalErrors) {
    console.error(formatEntry(entry));
  }
  console.error(`FAIL: ${fatalErrors.length} fatal parse error(s) encountered during official ESLint scan.`);
  process.exit(1);
}

if (obsidianmdErrors.length > 0) {
  console.error("\nobsidianmd/* Errors (Risks) that block Obsidian Community listing:");
  for (const entry of obsidianmdErrors) {
    console.error(formatEntry(entry));
  }
  console.error(
    `FAIL: ${obsidianmdErrors.length} obsidianmd/* Risks found (fix all before releasing to avoid auto-delisting).`
  );
  process.exit(1);
}

console.log("PASS: 0 obsidianmd/* Risks (official Obsidian auto-delisting gate passed)");
