import { refuseAgent } from "@/lib/agent-access";
import {
  applyFields,
  changedFields,
  checkFields,
  checkGame,
  GameFields,
  isSavable,
  missingParts,
  NEW_GAME,
  onlyChanges,
  toSheet,
} from "@/lib/game-sheet";
import { completeGame } from "@/lib/games";
import { getSupabaseServiceAdminClient } from "@/lib/supabase/server";
import { gameFolder } from "@/lib/upload-target";
import { Game } from "@/types/database";

const MAX_BODY = 100_000;
const NO_DATABASE = Response.json.bind(null, { error: "Agents need the site's database (SUPABASE_SERVICE_ROLE_KEY)" }, { status: 503 });

type Row = Game & { game_tag_links: Array<{ game_tags: { slug: string } | null }> };

async function loadCatalog() {
  const supabase = getSupabaseServiceAdminClient();
  if (!supabase) return null;
  const [games, tags, drafts] = await Promise.all([
    supabase.from("games").select("*, game_tag_links(game_tags(slug))"),
    supabase.from("game_tags").select("slug, name, name_es, category"),
    supabase.from("game_drafts").select("slug, note, author, created_at"),
  ]);
  const error = games.error ?? tags.error ?? drafts.error;
  if (error) throw new Error(error.message);
  return {
    supabase,
    tags: tags.data ?? [],
    drafts: drafts.data ?? [],
    games: ((games.data ?? []) as Row[]).map(({ game_tag_links: links, ...game }) =>
      completeGame({ ...game, tags: links.flatMap((link) => link.game_tags?.slug ?? []).sort() })
    ),
  };
}

const failure = (err: unknown) => {
  console.error("[agent games]", err);
  return Response.json({ error: "The site could not reach its games" }, { status: 500 });
};

/** Every game and tag, or the sheet of one game with ?slug= */
export async function GET(req: Request) {
  const refusal = refuseAgent(req);
  if (refusal) return refusal;
  try {
    const catalog = await loadCatalog();
    if (!catalog) return NO_DATABASE();
    const slug = new URL(req.url).searchParams.get("slug");
    if (slug) {
      const game = catalog.games.find((g) => g.slug === slug);
      return game
        ? Response.json({ sheet: toSheet(game) })
        : Response.json({ error: "There is no game with this address" }, { status: 404 });
    }
    return Response.json({
      games: catalog.games.map((game) => ({
        slug: game.slug,
        title: game.title,
        status: !game.is_published ? "hidden" : game.coming_soon ? "coming soon" : "published",
        missing: missingParts(game),
      })),
      drafts: catalog.drafts,
      tags: catalog.tags,
    });
  } catch (err) {
    return failure(err);
  }
}

/** Leaves a draft for an admin. It replaces an older draft of the same game, and never the game. */
export async function POST(req: Request) {
  const refusal = refuseAgent(req);
  if (refusal) return refusal;

  let body: { fields?: unknown; note?: unknown; author?: unknown };
  try {
    const raw = await req.text();
    if (raw.length > MAX_BODY) return Response.json({ error: "The draft is too large" }, { status: 413 });
    body = JSON.parse(raw) ?? {};
  } catch {
    return Response.json({ error: "The draft must be JSON" }, { status: 400 });
  }
  const { fields: given, note = "", author = "" } = body;
  if (typeof given !== "object" || given === null || Array.isArray(given)) {
    return Response.json({ error: "The draft must have fields" }, { status: 400 });
  }
  if (typeof note !== "string" || note.length > 1000 || typeof author !== "string" || author.length > 80) {
    return Response.json({ error: "note can have 1000 characters and author 80" }, { status: 400 });
  }

  if (!isSavable(note + author)) {
    return Response.json({ error: "note or author has hidden characters that cannot be saved" }, { status: 400 });
  }

  try {
    const catalog = await loadCatalog();
    if (!catalog) return NO_DATABASE();
    const tags = catalog.tags.map((tag) => tag.slug as string);
    const problems = checkFields(given as Record<string, unknown>, tags);
    const fields = given as Partial<GameFields>;
    if (fields.slug === undefined) problems.push("slug is missing");
    if (problems.length) return Response.json({ error: "The draft has mistakes", problems }, { status: 400 });

    const live = catalog.games.find((g) => g.slug === fields.slug);
    const before: GameFields = live ?? NEW_GAME;
    const after = applyFields(before, fields);
    problems.push(...checkGame(after, tags));

    // An admin's yes must not bring files, least of all scripts, from somewhere else
    const known = new Set([before.r2_base_url, before.thumbnail_url, ...before.screenshots]);
    const folder = `${gameFolder(after.slug)}/`;
    const isIn = (parent: string, address: string) =>
      address.startsWith(parent) && /^[a-zA-Z0-9_-][\w.-]*(\/[a-zA-Z0-9_-][\w.-]*)*$/.test(address.slice(parent.length));
    for (const address of [after.r2_base_url, after.thumbnail_url, ...after.screenshots]) {
      const isArt = address !== after.r2_base_url && isIn("/art/", address);
      if (address && !known.has(address) && !isArt && !isIn(folder, address)) problems.push(`${address} is not on this site: upload the file with the draft`);
    }
    if (problems.length) return Response.json({ error: "The draft has mistakes", problems }, { status: 400 });

    const changes = changedFields(before, after);
    if (!changes.length) {
      return Response.json({ error: "The draft changes nothing", problems: ["Everything is already like this"] }, { status: 400 });
    }
    const { error } = await catalog.supabase
      .from("game_drafts")
      .upsert(
        { slug: after.slug, id: crypto.randomUUID(), fields: live ? onlyChanges(live, fields) : fields, note, author, created_at: new Date().toISOString() },
        { onConflict: "slug" }
      );
    if (error) throw new Error(error.message);
    return Response.json({ isNew: !live, changes, missing: missingParts(after) });
  } catch (err) {
    return failure(err);
  }
}
