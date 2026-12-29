export const RUNTIME_VERSION = "0.5.1";
export const BUILD_FINGERPRINT = "0.5.1-release";

export function runtimeMatchesManifest(manifestVersion: string): boolean {
  return manifestVersion === RUNTIME_VERSION;
}
