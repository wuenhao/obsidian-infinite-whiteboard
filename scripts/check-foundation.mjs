import { spawnSync } from "node:child_process";

const checks = [
  "check-test-harness.mjs",
  "run-tests.mjs", "check-session-race.mjs", "check-save-boundaries.mjs",
  "check-document-isolation.mjs", "check-readonly-boundaries.mjs", "check-format-migrations.mjs",
  "check-migration-backup.mjs", "check-board-bundle.mjs", "check-board-embed.mjs", "check-extension-contract.mjs", "check-edit-history.mjs", "check-welcome-guide.mjs",
  "check-large-geometry.mjs", "check-display-reference.mjs", "check-install-safety.mjs", "check-crash-recovery.mjs"
];
for (const script of checks) {
  const result = spawnSync(process.execPath, [`scripts/${script}`], { stdio: "inherit" });
  if (result.error) throw result.error;
  if (result.status !== 0) { console.error(`Foundation check failed: ${script}`); process.exit(result.status ?? 1); }
}
console.log(`✓ ${checks.length} foundation check groups passed`);
