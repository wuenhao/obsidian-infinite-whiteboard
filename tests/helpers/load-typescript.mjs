import esbuild from "esbuild";

/** Load a pure TypeScript module without producing files or touching a Vault. */
export async function loadTypescript(path) {
  const result = await esbuild.build({ entryPoints: [path], bundle: true, platform: "node", format: "esm", write: false, logLevel: "silent" });
  return import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString("base64")}`);
}
