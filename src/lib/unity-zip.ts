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

/** Finds the one web build among some file names, and says what is wrong with it. */
export function findUnityBuild(names: string[]): {
  files: Array<Omit<UnityBuildFile, "blob"> & { name: string }>;
  problems: string[];
} {
  const files = names
    .filter((name) => !name.startsWith("__MACOSX/"))
    .flatMap((name) => {
      const kind = classifyUnityFile(name);
      return kind ? [{ name, ...kind }] : [];
    });
  if (!files.length) return { files, problems: [] };
  const problems = Object.keys(CONTENT_TYPES).flatMap((part) => {
    const count = files.filter((f) => f.targetFileName.startsWith(`Build.${part}`)).length;
    if (count === 1) return [];
    return [count ? `The Unity build has ${count} ${part} files, keep one` : `The Unity build has no ${part} file`];
  });
  return { files, problems };
}

export interface GamePack {
  /** What game.json says, or undefined in a zip with only a Unity build. */
  sheet: unknown;
  build: UnityBuildFile[];
  problems: string[];
  /** A file the sheet names, or null when the pack does not have it. */
  picture: (name: string) => Promise<File | null>;
}

/** Reads only the build files out of a zip. */
export const readUnityZip = async (file: File): Promise<UnityBuildFile[]> =>
  (await readGamePack(file)).build;

const clean = (name: string) => name.replaceAll("\\", "/").replace(/^(\.?\/)+/, "");

/** Reads a zip with a Unity build, a game.json and its pictures, in the browser. */
export async function readGamePack(file: File): Promise<GamePack> {
  if (/\.json$/i.test(file.name)) {
    return { ...parseSheet(await file.text()), build: [], picture: async () => null };
  }
  const JSZip = (await import("jszip")).default as typeof JSZipType;
  const zip = await JSZip.loadAsync(file);
  const entries = new Map(
    Object.values(zip.files)
      .filter((entry) => !entry.dir && !entry.name.startsWith("__MACOSX/"))
      .map((entry) => [clean(entry.name), entry])
  );

  const { files, problems } = findUnityBuild([...entries.keys()]);
  const build: UnityBuildFile[] = [];
  for (const { name, ...kind } of files) {
    build.push({ ...kind, blob: await entries.get(name)!.async("blob") });
  }

  const sheets = [...entries.keys()].filter((name) => name.split("/").pop() === "game.json");
  if (sheets.length > 1) problems.push("The pack has more than one game.json");
  const folder = sheets.length ? sheets[0].slice(0, -"game.json".length) : "";
  const parsed = sheets.length
    ? parseSheet(await entries.get(sheets[0])!.async("string"))
    : { sheet: undefined, problems: [] };
  return {
    sheet: parsed.sheet,
    build,
    problems: [...problems, ...parsed.problems],
    picture: async (name) => {
      const entry = entries.get(folder + clean(name));
      return entry ? new File([await entry.async("blob")], name) : null;
    },
  };
}

function parseSheet(json: string): { sheet: unknown; problems: string[] } {
  try {
    return { sheet: JSON.parse(json.replace(/^\uFEFF/, "")), problems: [] };
  } catch (err) {
    return { sheet: undefined, problems: [`game.json cannot be read: ${(err as Error).message}`] };
  }
}
