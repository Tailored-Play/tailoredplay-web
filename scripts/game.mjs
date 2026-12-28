// Prepares games for the site from the command line. Guide: .claude/skills/game-loader/SKILL.md
// Everything it sends waits for an admin. It cannot publish, delete or change a live game.
import { existsSync } from "node:fs";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

// Node reads the site's own TypeScript, and says so each time
process.removeAllListeners("warning");
const { applyFields, checkGame, conflicts, missingParts, NEW_GAME, onlyChanges, readSheet } = await import("../src/lib/game-sheet.ts");
const { findUnityBuild } = await import("../src/lib/unity-zip.ts");

const HELP = `Commands, from the website's folder:
  node scripts/game.mjs list                    every game, what it lacks, and waiting drafts
  node scripts/game.mjs tags                    the tags a game can have
  node scripts/game.mjs pull <game> <folder>    writes the game's sheet to <folder>/game.json
  node scripts/game.mjs check <folder>          says what is wrong with a pack, sends nothing
  node scripts/game.mjs send <folder> --note "what and why" --author "who"

A pack is a folder with game.json, its pictures and, if it changed, the Unity web build.
  --build <folder>   the build, when it is outside the pack
  --site <address>   otherwise GAME_LOADER_SITE, or http://localhost:3000
The key comes from GAME_LOADER_KEY, here or in .env.local.`;

class Stop extends Error {}
const PULLED = ".pulled.json";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const env = path.join(root, ".env.local");
if (existsSync(env)) process.loadEnvFile(env);

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    build: { type: "string" },
    note: { type: "string", default: "" },
    author: { type: "string", default: "" },
    site: { type: "string" },
  },
});
const site = (values.site ?? process.env.GAME_LOADER_SITE ?? "http://localhost:3000").replace(/\/$/, "");
const key = process.env.GAME_LOADER_KEY;

async function ask(address, body) {
  if (!key) throw new Stop("GAME_LOADER_KEY is missing. Ask the site's owner to add it to .env.local.");
  if (!/^https:\/\//.test(site) && !/^http:\/\/(localhost|127\.0\.0\.1)(:|$)/.test(site)) {
    throw new Stop("The site must use https, so the key stays private.");
  }
  const isForm = body instanceof FormData;
  const response = await fetch(`${site}${address}`, {
    method: body ? "POST" : "GET",
    redirect: "error",
    headers: { Authorization: `Bearer ${key}`, ...(body && !isForm && { "Content-Type": "application/json" }) },
    body: isForm || !body ? body : JSON.stringify(body),
  }).catch((err) => {
    throw new Stop(`${site} does not answer: ${err.cause?.message ?? err.message}`);
  });
  const answer = await response.json().catch(() => ({ error: `${site} answered ${response.status}` }));
  if (!response.ok) throw new Stop([answer.error, ...(answer.problems ?? []).map((p) => `- ${p}`)].join("\n"));
  return answer;
}

async function filesIn(folder) {
  const entries = await readdir(folder, { recursive: true, withFileTypes: true });
  return entries
    .filter((entry) => entry.isFile())
    .map((entry) => path.relative(folder, path.join(entry.parentPath, entry.name)).replaceAll("\\", "/"));
}

/** Reads a pack and everything wrong with it, as far as it can be known from here. */
async function readPack(folder) {
  const sheetPath = path.join(folder, "game.json");
  if (!existsSync(sheetPath)) throw new Stop(`There is no game.json in ${folder}`);
  let json;
  try {
    json = JSON.parse((await readFile(sheetPath, "utf8")).replace(/^\uFEFF/, ""));
  } catch (err) {
    throw new Stop(`game.json cannot be read: ${err.message}`);
  }
  // With a key it also knows the site's tags and games
  const catalog = key ? await ask("/api/agent/games") : null;
  const { fields, files, problems } = readSheet(json, catalog?.tags.map((tag) => tag.slug));

  const pictures = new Map();
  for (const name of [files.cover, ...(files.pictures ?? [])]) {
    if (!name || /^(https:\/)?\//.test(name)) continue;
    if (existsSync(path.join(folder, name))) pictures.set(name, path.join(folder, name));
    else problems.push(`${name} is not in the pack`);
  }
  const buildFolder = values.build ?? folder;
  if (!existsSync(buildFolder)) throw new Stop(`There is no folder ${buildFolder}`);
  const build = findUnityBuild(await filesIn(buildFolder));
  problems.push(...build.problems);
  if (values.build && !build.files.length) problems.push(`${values.build} has no Unity web build`);

  const isNew = catalog ? !catalog.games.some((game) => game.slug === fields.slug) : null;
  return {
    fields,
    files,
    pictures,
    problems,
    isNew,
    build: build.files.map((file) => ({ ...file, path: path.join(buildFolder, file.name) })),
  };
}

/** The rest of the checks of a new game. The site does them for a game it already has. */
function checkNew({ fields, files, build, problems }) {
  if (problems.length) return null;
  const game = applyFields(NEW_GAME, {
    ...fields,
    ...(files.cover && { thumbnail_url: "/pending" }),
    ...(files.pictures && { screenshots: ["/pending"] }),
    ...(build.length && { r2_base_url: "/pending" }),
  });
  problems.push(...checkGame(game));
  return missingParts(game);
}

const showMissing = ({ needed, nice }) => {
  if (needed.length) console.log(`Before it can be published it needs: ${needed.join(", ")}`);
  if (nice.length) console.log(`It would be better with: ${nice.join(", ")}`);
};

const isRemote = (name) => /^(https:\/)?\//.test(name);

/** Sends files to a new folder that the site picks. Returns the address of each one. */
async function upload(slug, files) {
  const { version, files: targets } = await ask("/api/agent/upload", { slug, fileNames: files.map((f) => f.name) });
  const addresses = [];
  for (const [i, target] of targets.entries()) {
    const bytes = files[i].bytes ?? (await readFile(files[i].path));
    console.log(`Sending ${files[i].name}, ${(bytes.length / 1024 / 1024).toFixed(1)} MB`);
    if (target.mode === "r2_presigned") {
      const { contentType, contentEncoding, cacheControl, ifNoneMatch } = target.headers;
      const put = await fetch(target.uploadUrl, {
        method: "PUT",
        headers: {
          ...(ifNoneMatch && { "If-None-Match": ifNoneMatch }),
          "Content-Type": contentType,
          "Cache-Control": cacheControl,
          ...(contentEncoding && { "Content-Encoding": contentEncoding }),
        },
        body: bytes,
      });
      if (!put.ok) throw new Stop(`The storage refused ${files[i].name} (${put.status})`);
    } else {
      const form = new FormData();
      for (const [name, value] of Object.entries({ slug, version, fileName: files[i].name })) form.append(name, value);
      form.append("file", new File([bytes], files[i].name));
      await ask("/api/agent/upload", form);
    }
    addresses.push(`${target.r2BaseUrl}/${files[i].name}`);
  }
  return addresses;
}

async function toWebp(file) {
  const { default: sharp } = await import("sharp");
  return sharp(file).rotate().resize({ width: 1600, withoutEnlargement: true }).webp({ quality: 82 }).toBuffer();
}

const need = (value, what) => {
  if (!value) throw new Stop(`Say ${what}.\n\n${HELP}`);
  return value;
};

const commands = {
  async list() {
    const { games, drafts } = await ask("/api/agent/games");
    for (const game of games) {
      console.log(`\n${game.slug} (${game.title}): ${game.status}`);
      showMissing(game.missing);
    }
    for (const draft of drafts) console.log(`\nWaiting draft: ${draft.slug}, by ${draft.author || "someone"}. ${draft.note}`);
  },
  async tags() {
    const { tags } = await ask("/api/agent/games");
    for (const tag of tags) console.log(`${tag.slug}  (${tag.category}: ${tag.name} / ${tag.name_es})`);
  },
  async pull(slug, folder) {
    need(slug, "which game");
    const target = path.join(need(folder, "in which folder"), "game.json");
    if (existsSync(target)) throw new Stop(`${target} already exists. Choose another folder.`);
    const { sheet } = await ask(`/api/agent/games?slug=${encodeURIComponent(slug)}`);
    await mkdir(folder, { recursive: true });
    await writeFile(target, `${JSON.stringify(sheet, null, 2)}\n`, { flag: "wx" });
    // Remembers how the game was, so sending this sheet never undoes what others change meanwhile
    await writeFile(path.join(folder, PULLED), JSON.stringify(sheet));
    console.log(`Wrote ${target}`);
  },
  async check(folder) {
    const pack = await readPack(need(folder, "which folder"));
    // Without a key a sheet can only be checked by itself
    const missing = pack.isNew === false ? null : checkNew(pack);
    if (pack.problems.length) throw new Stop(["The pack has mistakes:", ...pack.problems.map((p) => `- ${p}`)].join("\n"));
    console.log(`The pack is fine. Pictures: ${pack.pictures.size}. Build files: ${pack.build.length}.`);
    if (missing) showMissing(missing);
    if (pack.isNew === null) console.log("Without GAME_LOADER_KEY the tags were not checked against the site.");
    return pack;
  },
  async send(folder) {
    need(key, "the key in GAME_LOADER_KEY");
    need(values.note.trim(), "what changes and why with --note");
    const pack = await commands.check(folder);
    const { files, pictures, build } = pack;
    const pulled = path.join(folder, PULLED);
    const base = existsSync(pulled) ? readSheet(JSON.parse(await readFile(pulled, "utf8"))).fields : null;
    const fields =
      base?.slug === pack.fields.slug ? onlyChanges(applyFields(NEW_GAME, base), pack.fields) : pack.fields;
    if (fields !== pack.fields) {
      const { sheet } = await ask(`/api/agent/games?slug=${encodeURIComponent(fields.slug)}`);
      const before = applyFields(NEW_GAME, base);
      const both = conflicts(before, fields, applyFields(before, readSheet(sheet).fields));
      if (both.length) {
        throw new Stop(`The site changed since you pulled this sheet: ${both.join(", ")}. Pull it again to a new folder and redo your changes there.`);
      }
    } else if (!pack.isNew) {
      console.log("This sheet was not pulled from the site, so every value in it that differs counts as a change.");
    }

    if (pictures.size) {
      const names = [...pictures.keys()];
      const stamp = new Date().toISOString().replace(/\D/g, "").slice(0, 14);
      const addresses = await upload(
        fields.slug,
        await Promise.all(names.map(async (name, i) => ({ name: `image-${stamp}-${i}.webp`, bytes: await toWebp(pictures.get(name)) })))
      );
      const addressOf = (name) => (isRemote(name) ? name : addresses[names.indexOf(name)]);
      if (files.cover) fields.thumbnail_url = addressOf(files.cover);
      if (files.pictures) fields.screenshots = files.pictures.map(addressOf);
    }
    if (build.length) {
      const [first] = await upload(fields.slug, build.map((file) => ({ name: file.targetFileName, path: file.path })));
      fields.r2_base_url = first.slice(0, first.lastIndexOf("/"));
      fields.build_file_prefix = "Build";
    }
    const { isNew, changes, missing } = await ask("/api/agent/games", { fields, note: values.note, author: values.author });
    console.log(`The draft waits for an admin at ${site}/admin. ${isNew ? "It is a new game." : `It changes: ${changes.join(", ")}.`}`);
    showMissing(missing);
  },
};

try {
  const [name, ...args] = positionals;
  if (!name || !Object.hasOwn(commands, name)) {
    console.log(HELP);
    if (name) process.exitCode = 1;
  } else await commands[name](...args);
} catch (err) {
  console.error(err instanceof Stop ? err.message : err);
  process.exitCode = 1;
}
