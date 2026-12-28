import type JSZipType from "jszip";

export interface UnityBuildFile {
  targetFileName: string;
  contentType: string;
  contentEncoding?: "br" | "gzip";
  blob: Blob;
}

const PART = /\.(loader\.js|framework\.js|wasm|data)(\.br|\.gz)?$/;
const CONTENT_TYPES: Record<string, string> = {
  "loader.js": "application/javascript",
  "framework.js": "application/javascript",
  wasm: "application/wasm",
  data: "application/octet-stream",
};

/** Unity names its files after the folder. The site always calls them Build.*. */
export function classifyUnityFile(name: string): Omit<UnityBuildFile, "blob"> | null {
  const match = PART.exec(name.toLowerCase());
  if (!match) return null;
  const [, part, suffix = ""] = match;
  // Unity never compresses the loader
  if (part === "loader.js" && suffix) return null;
  return {
    targetFileName: `Build.${part}${suffix}`,
    contentType: CONTENT_TYPES[part],
    ...(suffix && { contentEncoding: suffix === ".br" ? "br" : "gzip" }),
  };
}

/** Reads the build files out of a zip, in the browser. */
export async function readUnityZip(file: File): Promise<UnityBuildFile[]> {
  const JSZip = (await import("jszip")).default as typeof JSZipType;
  const zip = await JSZip.loadAsync(file);
  const found: UnityBuildFile[] = [];
  for (const entry of Object.values(zip.files)) {
    const kind = entry.dir ? null : classifyUnityFile(entry.name);
    if (kind) found.push({ ...kind, blob: await entry.async("blob") });
  }
  return found;
}
