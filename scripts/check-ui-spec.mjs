import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const stylesCss = fs.readFileSync(path.join(root, "styles.css"), "utf8");

// 1. No Obsidian --interactive-accent leakage anywhere in styles.css
const accentMatches = [...stylesCss.matchAll(/--interactive-accent/g)];
assert.equal(
  accentMatches.length,
  0,
  `styles.css must not use --interactive-accent (found ${accentMatches.length}); use --freeform-blue tokens instead`
);

// 2. Required --freeform-* tokens must exist in both light and dark blocks
const requiredTokens = [
  "--freeform-blue",
  "--freeform-blue-soft",
  "--freeform-green",
  "--freeform-amber",
  "--freeform-red",
  "--freeform-sheet-bg",
  "--freeform-sheet-solid",
  "--freeform-card-bg",
  "--freeform-pill-bg",
  "--freeform-pill-solid",
  "--freeform-sep",
  "--freeform-fill",
  "--freeform-hover",
  "--freeform-label",
  "--freeform-secondary",
  "--freeform-tertiary",
  "--freeform-blur",
  "--freeform-card-shadow",
  "--freeform-shadow",
  "--freeform-pill-shadow"
];

const lightBlockMatch = stylesCss.match(/\.infinite-board-view\s*\{[^}]*--freeform-blue:[^}]*\}/s);
const darkBlockMatch = stylesCss.match(/\.theme-dark\s+\.infinite-board-view\s*\{[^}]*--freeform-blue:[^}]*\}/s);
assert.ok(lightBlockMatch, "styles.css missing light .infinite-board-view --freeform-* token block");
assert.ok(darkBlockMatch, "styles.css missing dark .theme-dark .infinite-board-view --freeform-* token block");

for (const token of requiredTokens) {
  assert.ok(lightBlockMatch[0].includes(`${token}:`), `light token block missing ${token}`);
  assert.ok(darkBlockMatch[0].includes(`${token}:`), `dark token block missing ${token}`);
}

// 3. Mobile/Tablet performance rules must remain enforced
assert.match(
  stylesCss,
  /\.infinite-board-view:is\(\.is-phone,\s*\.is-tablet\)\s*\{[^}]*--freeform-blur:\s*none;/s,
  "mobile/tablet must force --freeform-blur: none"
);
assert.match(
  stylesCss,
  /\.infinite-board-view:is\(\.is-phone,\s*\.is-tablet\)[\s\S]*?backdrop-filter:\s*none;/,
  "mobile/tablet must force backdrop-filter: none"
);
assert.match(
  stylesCss,
  /\.infinite-board-view:is\(\.is-phone,\s*\.is-tablet\)[\s\S]*?transition:\s*none\s*!important;/,
  "mobile/tablet must force transition: none !important"
);
assert.match(
  stylesCss,
  /\.infinite-board-view:is\(\.is-phone,\s*\.is-tablet\)[\s\S]*?animation:\s*none\s*!important;/,
  "mobile/tablet must force animation: none !important"
);

// 4. Obsidian community review hygiene across src/ and main.ts
const bannedPatterns = [
  { name: "innerHTML", re: /\.innerHTML\b/ },
  { name: "outerHTML", re: /\.outerHTML\b/ },
  { name: "insertAdjacentHTML", re: /\.insertAdjacentHTML\b/ },
  { name: "inline <style>", re: /<style[\s>]/i },
  { name: "cssText", re: /\.cssText\b/ },
  { name: "navigator.userAgent", re: /\bnavigator\.userAgent\b/ },
  { name: "document.write(", re: /\bdocument\.write\s*\(/ },
  { name: "eval(", re: /\beval\s*\(/ }
];

function walkTs(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkTs(full, out);
    else if (entry.isFile() && /\.(ts|tsx|js|mjs|cjs)$/.test(entry.name)) out.push(full);
  }
  return out;
}

const sourceFiles = [path.join(root, "main.ts"), ...walkTs(path.join(root, "src"))];
const violations = [];
for (const file of sourceFiles) {
  const rel = path.relative(root, file);
  const lines = fs.readFileSync(file, "utf8").split("\n");
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.trimStart().startsWith("//") || line.trimStart().startsWith("*")) continue;
    for (const pat of bannedPatterns) {
      if (pat.re.test(line)) {
        violations.push(`${rel}:${i + 1} [${pat.name}] ${line.trim()}`);
      }
    }
  }
}
assert.equal(
  violations.length,
  0,
  `Obsidian UI/security hygiene violations found:\n${violations.join("\n")}`
);

console.log(
  `✓ UI spec contract passed (0 --interactive-accent, ${requiredTokens.length} light/dark tokens, mobile perf rules, ${sourceFiles.length} source files clean)`
);
