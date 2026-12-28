// The private game loader, end to end: packs, tags, chat rules, publishing, agent drafts.
// Needs test-supabase.mjs and a DEVELOPMENT server (files are kept in public/builds):
//   node .claude/skills/web-launch-checks/scripts/test-supabase.mjs 3156
//   NEXT_PUBLIC_SUPABASE_URL=http://localhost:3156 NEXT_PUBLIC_SUPABASE_ANON_KEY=stub
//   SUPABASE_SERVICE_ROLE_KEY=service-key GAME_LOADER_KEY=<32 characters> npx next dev -p 3168
// Run with GAME_LOADER_KEY and SITE_FOLDER=<the website's folder>. Restart the database before repeating.
const { chromium } = require("playwright-core");
const JSZip = require("jszip");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const BASE = process.env.BASE ?? "http://localhost:3168";
const SUPA = process.env.SUPA ?? "http://localhost:3156";
const SITE_FOLDER = process.env.SITE_FOLDER;
const KEY = process.env.GAME_LOADER_KEY;
const PICTURES = process.env.PICTURES;
let failures = 0;
const check = (name, ok, extra = "") => {
  if (!ok) failures++;
  console.log(ok ? "ok  " : "FAIL", name, ok ? "" : extra);
};
const sql = async (statement) =>
  (await fetch(`${SUPA}/sql`, { method: "POST", body: JSON.stringify({ sql: statement }) })).json();
const gameRow = async (slug) => (await sql(`select * from games where slug = '${slug}'`))[0];
const tagsOf = async (slug) =>
  (await sql(`select t.slug from game_tag_links l join games g on g.id = l.game_id join game_tags t on t.id = l.tag_id where g.slug = '${slug}' order by 1`)).map((r) => r.slug);
const agent = (address, body, key = KEY) =>
  fetch(`${BASE}${address}`, {
    method: body ? "POST" : "GET",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: body && JSON.stringify(body),
  });
const cli = (...args) => {
  try {
    return { ok: true, text: execFileSync("node", [path.join(SITE_FOLDER, "scripts/game.mjs"), ...args, "--site", BASE], { encoding: "utf8", stdio: "pipe" }) };
  } catch (e) {
    return { ok: false, text: `${e.stdout}${e.stderr}` };
  }
};

const SHEET = {
  slug: "loader-test", title: "Loader Test", tagline: "Line", description: "Text", how_to_play: ["One", "Two"],
  es: { tagline: "Línea", description: "Texto", how_to_play: ["Uno", "Dos"] }, tags: ["cards", "tense"],
  min_players: 3, max_players: 6, ideal_duration_mins: 20, min_age: 12, best_age_from: 25, best_age_to: 60,
  experience: 2, play_style: "teams", needs_mute: true,
  chat_rules: [{ moment: "tutorial", limit: "free" }, { moment: "after_tutorial", limit: "words", words: 1 }, { moment: "event", event: "vote", limit: "free", note: "Argue!" }],
  accent_color: "#123abc", cover: "art/cover.png", pictures: ["art/one.png"], sync_type: "synced_singleplayer",
  ads_mode: "force_off", sort_order: 5,
};
const BUILD = ["loader.js", "framework.js.br", "wasm.br", "data.br"];

(async () => {
  const browser = await chromium.launch({ channel: process.env.CHANNEL ?? "chrome", headless: true });
  const context = await browser.newContext({ bypassCSP: true, viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  page.setDefaultTimeout(9000);
  const asked = [];
  let answer = true;
  page.on("dialog", (dialog) => {
    asked.push(dialog.message());
    return answer ? dialog.accept() : dialog.dismiss();
  });
  const png = await page.screenshot();
  const packOf = async (sheet, { build = BUILD, art = true } = {}) => {
    const zip = new JSZip();
    zip.file("pack/game.json", JSON.stringify(sheet));
    if (art) for (const name of ["cover", "one"]) zip.file(`pack/art/${name}.png`, png);
    for (const name of build) zip.file(`pack/Build/Loader.${name}`, name);
    return { name: "pack.zip", mimeType: "application/zip", buffer: await zip.generateAsync({ type: "nodebuffer" }) };
  };
  const status = page.getByRole("main").getByRole("status");
  const load = async (file) => page.getByLabel("Load a game pack").setInputFiles(file);
  const save = async (title) => {
    await page.getByRole("button", { name: "Save game" }).click();
    await page.getByText(`${title} is saved.`).waitFor();
  };
  const shot = (name) => PICTURES && page.screenshot({ path: path.join(PICTURES, `loader-${name}.png`), fullPage: true });

  // --- Who gets in
  await page.goto(`${BASE}/admin`);
  await page.getByText("This page is for admins").waitFor();
  check("a visitor cannot open the loader", (await page.getByLabel("Load a game pack").count()) === 0);
  await page.goto(`${BASE}/account`);
  await page.getByLabel("Email", { exact: true }).fill("loader@example.com");
  await page.getByRole("button", { name: "Send me a code" }).click();
  await page.getByLabel("Code from the email").fill("123456");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.getByText("Signed in as").waitFor();
  await page.goto(`${BASE}/admin`);
  await page.getByText("This page is for admins").waitFor();
  check("an account without the role cannot open it", true);
  for (const route of ["r2-presign", "local-upload"]) {
    const answer = await page.evaluate(async (r) => (await fetch(`/api/admin/${r}`, { method: "POST", body: "{}" })).status, route);
    check(`nor upload through ${route}`, answer === 403, answer);
  }
  await sql("update profiles set role = 'admin' where id = (select id from auth.users where email = 'loader@example.com')");
  await page.goto(`${BASE}/admin`);
  await page.getByRole("heading", { name: "Abyssal Relics" }).waitFor();

  // --- A pack with mistakes
  await load(await packOf({ ...SHEET, min_players: 1, tags: ["nope"], titel: "x" }, { build: BUILD.slice(1), art: false }));
  await status.getByText("nothing was loaded").waitFor();
  const said = await status.innerText();
  for (const word of ["min_players", "nope", "titel", "loader.js", "art/cover.png"]) check(`a bad pack names ${word}`, said.includes(word), said);
  check("a bad pack saves nothing", !(await gameRow("loader-test")));

  const broken = await packOf(SHEET).then((pack) => JSZip.loadAsync(pack.buffer));
  broken.file("pack/art/one.png", "not a picture");
  await load({ name: "pack.zip", mimeType: "application/zip", buffer: await broken.generateAsync({ type: "nodebuffer" }) });
  await status.getByText("one.png is not a picture").waitFor();
  check("a broken picture is named", true);

  // --- A whole game from one pack
  await load(await packOf(SHEET));
  await page.getByRole("heading", { name: "What it fills in" }).waitFor();
  await shot("new");
  check("a loaded pack waits for a person", !(await gameRow("loader-test")));
  await save("Loader Test");
  let row = await gameRow("loader-test");
  const plain = { title: "Loader Test", tagline: "Line", description: "Text", how_to_play: "One\nTwo", min_players: 3, max_players: 6, ideal_duration_mins: 20, min_age: 12, best_age_from: 25, best_age_to: 60, experience: 2, play_style: "teams", needs_mute: true, accent_color: "#123abc", sync_type: "synced_singleplayer", ads_mode: "force_off", sort_order: 5, is_published: false, coming_soon: false, build_file_prefix: "Build" };
  for (const [key, value] of Object.entries(plain)) check(`the pack fills in ${key}`, row[key] === value, row[key]);
  check("the pack fills in Spanish", row.translations.es.how_to_play === "Uno\nDos" && row.translations.es.tagline === "Línea");
  check("the pack fills in chat rules", row.chat_rules.length === 3 && row.chat_rules[1].words === 1 && row.chat_rules[2].event === "vote");
  check("the pack fills in tags", (await tagsOf("loader-test")).join() === "cards,tense");
  const fileOf = (address) => fetch(`${BASE}${address}`);
  const cover = await fileOf(row.thumbnail_url);
  check("the cover is served as WebP", cover.ok && cover.headers.get("content-type") === "image/webp", row.thumbnail_url);
  check("its picture is served", row.screenshots.length === 1 && (await fileOf(row.screenshots[0])).ok);
  const wasm = await fetch(`${BASE}${row.r2_base_url}/Build.wasm.br`, { method: "HEAD" });
  check("the build is served with its compression", wasm.ok && wasm.headers.get("content-encoding") === "br", `${row.r2_base_url} ${wasm.status}`);

  // --- Editing an older game
  const before = await gameRow("abyssal-relics");
  await page.getByRole("button", { name: "Edit Abyssal Relics" }).click();
  await sql("update games set ideal_duration_mins = 11 where slug = 'abyssal-relics'"); // changed elsewhere meanwhile
  await sql("update games set title = 'Abyssal Renamed' where slug = 'abyssal-relics'");
  await page.getByLabel("One line about it", { exact: true }).fill("A new line");
  await page.getByLabel("One line about it", { exact: true }).press("Enter");
  const spanish = JSON.stringify({ ...before.translations.es, description: "Cambiada en otra pestaña" });
  await sql(`update games set translations = '{"es":${spanish}}' where slug = 'abyssal-relics'`);
  await page.getByLabel("One line about it (Spanish)").fill("Otra línea");
  answer = false;
  await page.getByRole("button", { name: "Tags", exact: true }).click();
  await page.getByRole("button", { name: "Back to the list" }).click();
  await page.getByRole("link", { name: "Help" }).first().click();
  answer = true;
  await page.evaluate(() => (location.hash = "main"));
  await page.waitForTimeout(300);
  await page.evaluate(() => history.back());
  await page.waitForTimeout(300);
  answer = false;
  await page.evaluate(() => history.back());
  await page.waitForTimeout(500);
  await page.getByRole("button", { name: "Games", exact: true }).click(); // already there, so it must not ask
  answer = true;
  check("leaving with unsaved work asks first", asked.length === 4 && page.url().endsWith("/admin") && (await page.getByLabel("One line about it", { exact: true }).inputValue()) === "A new line", asked.length);
  check("Enter in a text does not save", (await gameRow("abyssal-relics")).tagline !== "A new line");
  await save("Abyssal Relics");
  const after = await gameRow("abyssal-relics");
  const changed = Object.keys(before).filter((key) => JSON.stringify(before[key]) !== JSON.stringify(after[key]));
  check("editing changes only what was edited", changed.sort().join() === "ideal_duration_mins,tagline,title,translations" && after.translations.es.description.startsWith("Cambiada") && after.translations.es.tagline === "Otra línea" && after.ideal_duration_mins === 11, changed.join());

  await load({ name: "short.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify({ slug: "loader-test", max_players: 7 })) });
  await page.getByRole("heading", { name: "What would change" }).waitFor();
  check("a sheet for an older game shows the change", (await page.locator("table tbody tr").count()) === 1);
  await save("Loader Test");
  row = await gameRow("loader-test");
  check("and changes nothing else", row.max_players === 7 && row.title === "Loader Test" && (await tagsOf("loader-test")).length === 2);

  const many = Array.from({ length: 12 }, (_, i) => ({ moment: "event", event: `e${i}`, limit: "free", note: "é".repeat(200), note_es: "é".repeat(200) }));
  await load({ name: "rules.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify({ slug: "loader-test", chat_rules: many })) });
  await page.getByRole("heading", { name: "What would change" }).waitFor();
  await save("Loader Test");
  check("the longest chat rules fit", (await gameRow("loader-test")).chat_rules.length === 12);
  await sql(`update games set chat_rules = '${JSON.stringify(SHEET.chat_rules)}' where slug = 'loader-test'`);
  await page.reload();

  // --- A tag that disappears while a new game is open
  await sql("insert into game_tags (slug, name, category) values ('short-lived', 'Short lived', 'mood')");
  await page.reload();
  await page.getByRole("button", { name: "Add a game by hand" }).click();
  await page.getByLabel("Name", { exact: true }).fill("Second Test");
  await page.getByRole("button", { name: "Short lived" }).click();
  await sql("delete from game_tags where slug = 'short-lived'");
  await page.getByRole("button", { name: "Save game" }).click();
  await status.getByText("unknown tags: short-lived").waitFor();
  await page.getByRole("button", { name: "short-lived" }).click();
  await save("Second Test");
  check("a tag that disappears does not block a new game", Boolean(await gameRow("second-test")));

  // --- Limits and publishing
  await page.getByRole("button", { name: "Edit Loader Test" }).click();
  await page.getByLabel("Fewest players").fill("1");
  await page.getByRole("button", { name: "Save game" }).click();
  check("one player is refused by the form", !(await page.getByLabel("Fewest players").evaluate((el) => el.validity.valid)) && (await gameRow("loader-test")).min_players === 3);
  await page.getByLabel("Fewest players").fill("3");
  await page.locator("label").filter({ hasText: /^Description(?! \(Spanish)/ }).locator("textarea").fill("");
  await page.getByLabel("Published").check();
  await page.getByRole("button", { name: "Save game" }).click();
  await status.getByText("a description").waitFor();
  check("an incomplete game is not published, and it says why", (await gameRow("loader-test")).is_published === false);
  await page.locator("label").filter({ hasText: /^Description(?! \(Spanish)/ }).locator("textarea").fill("Text again");
  const where = await page.getByLabel(/^Where the build is/).inputValue();
  await page.getByLabel(/^Where the build is/).fill("/nothing-here");
  await page.getByRole("button", { name: "Save game" }).click();
  await status.getByText("there is no Unity build").waitFor();
  check("a made-up build address is not published", (await gameRow("loader-test")).is_published === false);
  await page.getByLabel("Published").uncheck();
  await save("Loader Test");
  await page.getByRole("button", { name: "Edit Loader Test" }).click();
  await page.getByLabel("Published").check();
  await page.getByRole("button", { name: "Save game" }).click();
  await status.getByText("there is no Unity build").waitFor();
  check("nor in two steps", (await gameRow("loader-test")).is_published === false);
  await page.getByLabel(/^Where the build is/).fill(where);
  await page.getByLabel("Players must mute their call").uncheck();
  await save("Loader Test");
  row = await gameRow("loader-test");
  check("a complete game is published, and mute can be changed", row.is_published === true && row.needs_mute === false);

  // --- Chat rules by hand
  await page.getByRole("button", { name: "Edit Loader Test" }).click();
  await page.getByRole("button", { name: "Add a chat rule" }).click();
  const rule = page.getByRole("group", { name: "Chat rule 4" });
  await rule.getByRole("combobox", { name: /^Rule/ }).selectOption("silent");
  await shot("edit");
  await page.getByRole("button", { name: "Remove chat rule 1" }).click();
  await save("Loader Test");
  row = await gameRow("loader-test");
  check("chat rules can be added and removed by hand", JSON.stringify(row.chat_rules.map((r) => [r.moment, r.limit])) === '[["after_tutorial","words"],["event","free"],["game","silent"]]', JSON.stringify(row.chat_rules));

  // --- Search
  await page.getByLabel("Search by name or tag").fill("cartas");
  check("search finds a game by its tag, also in Spanish", (await page.getByRole("button", { name: /^Edit / }).count()) === 1);
  await page.getByLabel("Search by name or tag").fill("");
  await page.getByRole("button", { name: /^Hidden/ }).click();
  check("the list can show one state", !(await page.getByRole("heading", { name: "Loader Test" }).count()));
  await page.getByRole("button", { name: /^All/ }).click();
  await shot("list");

  // --- Tags
  await page.getByRole("button", { name: "Tags", exact: true }).click();
  await page.getByRole("button", { name: "Add a tag" }).click();
  await page.getByLabel("Name", { exact: true }).fill("Noche de amigos");
  await page.getByLabel("Name in Spanish").fill("Noche de amigos");
  await page.getByLabel("Group").selectOption("occasion");
  await page.getByRole("button", { name: "Save tag" }).click();
  await page.getByText("Noche de amigos is saved.").waitFor();
  await page.getByRole("button", { name: "Edit Cards" }).click();
  await page.getByLabel("Name", { exact: true }).fill("Card games");
  await page.getByRole("button", { name: "Save tag" }).click();
  await page.getByText("Card games is saved.").waitFor();
  check("a renamed tag stays on its games", (await tagsOf("loader-test")).includes("cards"));
  await page.getByRole("button", { name: "Edit Board" }).click();
  await page.getByLabel("Name", { exact: true }).fill("card games");
  await page.getByRole("button", { name: "Save tag" }).click();
  await page.getByText("There is already a tag called").waitFor();
  check("two tags cannot have the same name", true);
  await page.getByRole("button", { name: "Cancel" }).click();
  await page.getByRole("button", { name: "Add a tag" }).click();
  await page.getByLabel("Name", { exact: true }).fill("Cards");
  await page.getByRole("button", { name: "Save tag" }).click();
  await page.getByText("Cards is saved.").waitFor();
  await sql("delete from game_tags where slug = 'cards-2'");
  await page.reload();
  await page.getByRole("button", { name: "Tags", exact: true }).click();
  await sql("update game_tags set name_es = 'Mesa' where slug = 'board'");
  await page.getByRole("button", { name: "Move Board up" }).click();
  await page.getByText("Board moved up.").waitFor();
  const types = (await sql("select slug from game_tags where category = 'type' order by sort_order")).map((t) => t.slug);
  check("moving a tag keeps a newer name", (await sql("select name_es from game_tags where slug = 'board'"))[0].name_es === "Mesa");
  check("tags can be reordered", types[0] === "board" && types[1] === "cards", types.join());
  await page.getByRole("button", { name: "Edit Card games" }).click();
  await shot("tags");
  await page.getByLabel("Merge into another tag").selectOption({ label: "Board" });
  await page.getByRole("button", { name: "Merge", exact: true }).click();
  await page.getByText("Card games is now part of Board.").waitFor();
  check("merging moves the games", (await tagsOf("loader-test")).join() === "board,tense");
  await page.getByRole("button", { name: "Edit Tense" }).click();
  await page.getByRole("button", { name: "Delete this tag" }).click();
  await page.getByText("Tense was deleted.").waitFor();
  check("deleting a tag keeps the game", (await tagsOf("loader-test")).join() === "board" && (await gameRow("loader-test")).is_published);

  // --- Agents
  check("a wrong key is refused", (await agent("/api/agent/games", null, "x".repeat(40))).status === 401);
  check("a wrong key cannot upload", (await agent("/api/agent/upload", { slug: "x", fileNames: ["Build.data"] }, "")).status === 401);
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "pack-"));
  check("an agent lists games", cli("list").text.includes("loader-test (Loader Test): published"));
  check("an agent lists tags", cli("tags").text.includes("push-your-luck"));
  check("an agent downloads a sheet", cli("pull", "loader-test", folder).ok);
  const sheet = JSON.parse(fs.readFileSync(path.join(folder, "game.json"), "utf8"));
  fs.writeFileSync(path.join(folder, "game.json"), JSON.stringify({ ...sheet, tagline: "From an agent", cover: "new.png" }));
  check("a missing picture is noticed", cli("check", folder).text.includes("new.png is not in the pack"));
  fs.writeFileSync(path.join(folder, "new.png"), png);
  for (const name of BUILD) fs.writeFileSync(path.join(folder, `Web.${name}`), name);
  check("a draft needs a note", !cli("send", folder).ok);
  await sql("update games set max_players = 9 where slug = 'loader-test'"); // the admin, after the agent looked
  const live = JSON.stringify(await gameRow("loader-test"));
  const sent = cli("send", folder, "--note", "Better line", "--author", "Tester");
  check("an agent sends a draft with files", sent.ok && sent.text.includes("tagline") && !sent.text.includes("max_players"), sent.text);
  check("a draft changes nothing on the site", JSON.stringify(await gameRow("loader-test")) === live);
  const refused = async (name, fields, problem) => {
    const answer = await agent("/api/agent/games", { fields });
    const text = await answer.text();
    check(name, answer.status === 400 && text.includes(problem), text);
  };
  await refused("an agent cannot publish", { slug: "loader-test", is_published: true }, "is_published");
  await refused("nor name another game's id", { slug: "loader-test", id: "x" }, "id is not a field");
  await refused("nor bring scripts from elsewhere", { slug: "loader-test", r2_base_url: "https://evil.example/b" }, "not on this site");
  await refused("nor step out of its folder", { slug: "loader-test", r2_base_url: "/builds/loader-test/../other" }, "");
  for (const way of ["%2e%2e", "%2E.", "..%2f", ".", "a\\..\\b", "x?y", "x#y"]) {
    await refused(`nor with ${way}`, { slug: "loader-test", r2_base_url: `/builds/loader-test/${way}/other/v1` }, "");
  }
  await refused("nor use pictures as a build", { slug: "loader-test", r2_base_url: "/art/x" }, "not on this site");
  await refused("nor send one player", { slug: "loader-test", min_players: 1 }, "min_players");
  await refused("nor send an unknown tag", { slug: "loader-test", tags: ["nope"] }, "nope");
  await refused("nor a new game without a name", { slug: "brand-new" }, "title");
  for (const method of ["DELETE", "PUT", "PATCH"]) {
    const answer = await fetch(`${BASE}/api/agent/games?slug=loader-test`, { method, headers: { Authorization: `Bearer ${KEY}` } });
    check(`agents have no ${method}`, answer.status === 405, answer.status);
  }
  const form = new FormData();
  for (const [k, v] of Object.entries({ slug: "loader-test", version: row.r2_base_url.split("/").pop(), fileName: "Build.loader.js" })) form.append(k, v);
  form.append("file", new File(["bad"], "Build.loader.js"));
  const overwrite = await fetch(`${BASE}/api/agent/upload`, { method: "POST", headers: { Authorization: `Bearer ${KEY}` }, body: form });
  check("an agent cannot replace the files of a live game", overwrite.status === 400 && (await (await fileOf(`${row.r2_base_url}/Build.loader.js`)).text()) === "loader.js");

  await page.getByRole("button", { name: "Games", exact: true }).click();
  await sql("update games set ideal_duration_mins = 33 where slug = 'loader-test'"); // while the draft waits
  await agent("/api/agent/games", { fields: { slug: "abyssal-relics", build_file_prefix: "Nothing" }, note: "n" });
  await page.reload();
  await page.getByRole("button", { name: "Review abyssal-relics" }).click();
  await page.getByRole("button", { name: "Save game" }).click();
  await status.getByText("there is no Unity build").waitFor();
  check("a draft cannot point a live game at no build", (await gameRow("abyssal-relics")).build_file_prefix === "Build");
  await page.getByRole("button", { name: "Back to the list" }).click();
  await page.getByRole("button", { name: "Discard the draft of abyssal-relics" }).click();
  await page.getByText("The draft was discarded.").waitFor();
  await page.getByRole("button", { name: "Review loader-test" }).click();
  await page.getByRole("heading", { name: "What would change" }).waitFor();
  await page.getByText("Prepared by Tester: Better line").waitFor();
  check("the review shows only what changes", (await page.locator("table tbody tr").count()) === 3, await page.locator("table tbody").innerText());
  await shot("review");
  await save("Loader Test");
  row = await gameRow("loader-test");
  check("accepting a draft saves it", row.tagline === "From an agent" && row.r2_base_url.includes("/agent-") && row.is_published && row.max_players === 9 && row.ideal_duration_mins === 33);
  check("the draft is gone afterwards", (await sql("select * from game_drafts")).length === 0);
  await sql("update games set tagline = 'The admin again' where slug = 'loader-test'");
  const stale = cli("send", folder, "--note", "again");
  check("a second draft cannot bring back an old line", !stale.ok && stale.text.includes("tagline"), stale.text);
  await sql("update games set tagline = 'From an agent' where slug = 'loader-test'");
  await agent("/api/agent/games", { fields: { slug: "loader-test", tagline: "Unwanted" }, note: "n" });
  await page.reload();
  await page.getByRole("button", { name: "Discard the draft of loader-test" }).click();
  await page.getByText("The draft was discarded.").waitFor();
  check("a discarded draft changes nothing", (await gameRow("loader-test")).tagline === "From an agent" && (await sql("select * from game_drafts")).length === 0);

  fs.rmSync(folder, { recursive: true });
  await browser.close();
  console.log(failures ? `${failures} FAILED` : "all passed");
  process.exit(failures ? 1 : 0);
})().catch((e) => {
  console.error("STOPPED", e.message.slice(0, 900));
  process.exit(1);
});
