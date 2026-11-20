import esbuild from "esbuild";
import { rm } from "node:fs/promises";

const performanceOnly = process.argv[2] === "performance";
const outfile = performanceOnly ? ".test-dist/performance.test.cjs" : ".test-dist/all.test.cjs";
try {
  await esbuild.build({
    stdin: {
      contents: `import "./${performanceOnly ? "tests/performance.test" : "tests/all.test"}"; export { completeTests } from "./tests/test-harness";`,
      resolveDir: process.cwd()
    },
    bundle: true,
    platform: "node",
    format: "cjs",
    target: "node20",
    outfile,
    logLevel: "silent"
  });
  const suite = await import(new URL(`../${outfile}`, import.meta.url));
  await (suite.completeTests ?? suite.default.completeTests)();
} finally {
  await rm(".test-dist", { recursive: true, force: true });
}
