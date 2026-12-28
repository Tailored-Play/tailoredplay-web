"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Choice, Status, Text } from "@/components/admin/fields";
import { deleteTag, mergeTags, saveTag } from "@/lib/game-admin";
import { TAG_CATEGORIES, toSlug } from "@/lib/game-sheet";
import { getGames, getTags } from "@/lib/store/platform-store";
import { GameTag, TagCategory } from "@/types/database";

const CATEGORIES = Object.keys(TAG_CATEGORIES) as TagCategory[];
type Draft = Pick<GameTag, "name" | "name_es" | "category"> & { id?: string };

/** The tags that describe games, in the order players see them. */
export function TagsPanel() {
  const [tags, setTags] = useState<GameTag[]>([]);
  const [uses, setUses] = useState<Map<string, number>>(new Map());
  const [draft, setDraft] = useState<Draft | null>(null);
  const [mergeInto, setMergeInto] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);

  const load = useCallback(async () => {
    const [nextTags, games] = await Promise.all([getTags(), getGames(true)]);
    const counts = new Map<string, number>();
    for (const slug of games.flatMap((game) => game.tags)) counts.set(slug, (counts.get(slug) ?? 0) + 1);
    setTags(nextTags);
    setUses(counts);
  }, []);
  useEffect(() => {
    const timer = setTimeout(() => {
      load().catch((e: Error) => setMessage(e.message));
    }, 0);
    return () => clearTimeout(timer);
  }, [load]);

  const run = async (action: () => Promise<string>) => {
    setIsBusy(true);
    try {
      const done = await action();
      setDraft(null);
      await load();
      setMessage(done);
    } catch (err) {
      setMessage((err as Error).message);
    }
    setIsBusy(false);
  };
  const open = (next: Draft | null) => {
    setDraft(next);
    setMergeInto("");
    setMessage(null);
  };

  const gamesWith = (tag: GameTag) => {
    const count = uses.get(tag.slug) ?? 0;
    return count === 1 ? "1 game" : `${count} games`;
  };
  const inCategory = (category: TagCategory) => tags.filter((tag) => tag.category === category);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft) return;
    const name = draft.name.trim();
    const old = tags.find((tag) => tag.id === draft.id);
    const last = Math.max(0, ...inCategory(draft.category).map((tag) => tag.sort_order));
    // Games and saved searches know a tag by its slug, so a new name keeps it
    const base = toSlug(name).slice(0, 36).replace(/-$/, "");
    if (!base) return setMessage("The name needs letters or numbers.");
    if (tags.some((tag) => tag.id !== draft.id && tag.name.toLowerCase() === name.toLowerCase())) {
      return setMessage(`There is already a tag called ${name}. To join two tags, edit one and merge it.`);
    }
    // A renamed tag may still hold the slug of its first name
    let slug = base;
    for (let i = 2; tags.some((tag) => tag.slug === slug); i++) slug = `${base}-${i}`;
    const texts = { name, name_es: draft.name_es.trim() };
    const place = { category: draft.category, sort_order: last + 10 };
    void run(async () => {
      await saveTag(
        old
          ? {
              id: old.id,
              // Only what changed here, in case the other name changed in another tab
              ...(old.name !== texts.name && { name }),
              ...(old.name_es !== texts.name_es && { name_es: texts.name_es }),
              ...(old.category !== draft.category && place),
            }
          : { slug, ...texts, ...place }
      );
      return `${name} is saved.`;
    });
  };

  const handleMove = (tag: GameTag, by: -1 | 1) => {
    const list = inCategory(tag.category);
    const from = list.indexOf(tag);
    [list[from], list[from + by]] = [list[from + by], list[from]];
    void run(async () => {
      for (const [i, item] of list.entries()) {
        const sort_order = (i + 1) * 10;
        if (item.sort_order !== sort_order) await saveTag({ id: item.id, sort_order });
      }
      return `${tag.name} moved ${by < 0 ? "up" : "down"}.`;
    });
  };

  const handleDelete = (tag: GameTag) => {
    if (!window.confirm(`Delete the tag ${tag.name}? ${gamesWith(tag)} will lose it. The games stay.`)) return;
    void run(async () => {
      await deleteTag(tag);
      return `${tag.name} was deleted.`;
    });
  };

  const handleMerge = (from: GameTag) => {
    const into = tags.find((tag) => tag.id === mergeInto);
    if (!into) return;
    if (!window.confirm(`Merge ${from.name} into ${into.name}? Its games get ${into.name}, and ${from.name} disappears.`)) {
      return;
    }
    void run(async () => {
      await mergeTags(from, into);
      return `${from.name} is now part of ${into.name}.`;
    });
  };

  const editor = draft && (
    <form onSubmit={handleSave} className="rounded-2xl bg-mist p-4">
      <div className="grid gap-x-4 gap-y-2 sm:grid-cols-3">
        <Text label="Name" required maxLength={40} value={draft.name} onChange={(name) => setDraft({ ...draft, name })} />
        <Text label="Name in Spanish" maxLength={40} value={draft.name_es} onChange={(name_es) => setDraft({ ...draft, name_es })} />
        <Choice label="Group" value={draft.category} options={TAG_CATEGORIES} onChange={(category) => setDraft({ ...draft, category })} />
      </div>
      <div className="mt-3 flex flex-wrap gap-3">
        <button type="submit" disabled={isBusy} className="btn btn-play btn-small">
          Save tag
        </button>
        <button type="button" onClick={() => open(null)} className="btn btn-small">
          Cancel
        </button>
      </div>
    </form>
  );

  return (
    <div className="space-y-5">
      <Status message={message} />
      {draft && !draft.id ? (
        editor
      ) : (
        <button
          type="button"
          onClick={() => open({ name: "", name_es: "", category: "type" })}
          className="btn btn-play"
        >
          Add a tag
        </button>
      )}
      <div className="grid items-start gap-6 lg:grid-cols-2">
        {CATEGORIES.map((category) => {
          const list = inCategory(category);
          return (
            <section key={category} aria-labelledby={`tags-${category}`} className="card">
              <h2 id={`tags-${category}`} className="text-xl">
                {TAG_CATEGORIES[category]}
              </h2>
              {list.length === 0 && <p className="mt-2 text-ink-soft">No tags here.</p>}
              <ul className="mt-2 space-y-1">
                {list.map((tag, i) =>
                  draft?.id === tag.id ? (
                    <li key={tag.id} className="space-y-3 py-2">
                      {editor}
                      <div className="flex flex-wrap items-end gap-3 px-4">
                        <label className="field-label mb-0">
                          Merge into another tag
                          <select
                            value={mergeInto}
                            onChange={(e) => setMergeInto(e.target.value)}
                            className="field mt-1 font-normal"
                          >
                            <option value="">Choose a tag</option>
                            {tags
                              .filter((other) => other.id !== tag.id)
                              .map((other) => (
                                <option key={other.id} value={other.id}>
                                  {other.name}
                                </option>
                              ))}
                          </select>
                        </label>
                        <button
                          type="button"
                          disabled={isBusy || !mergeInto}
                          onClick={() => handleMerge(tag)}
                          className="btn btn-small"
                        >
                          Merge
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleDelete(tag)}
                          className="min-h-11 px-2 font-semibold text-alert underline"
                        >
                          Delete this tag
                        </button>
                      </div>
                    </li>
                  ) : (
                    <li key={tag.id} className="flex flex-wrap items-center gap-x-3">
                      <p className="min-w-40 flex-1">
                        <span className="font-semibold">{tag.name}</span>{" "}
                        <span className="text-ink-soft">
                          {tag.name_es || "no Spanish name"}, {gamesWith(tag)}
                        </span>
                      </p>
                      <button
                        type="button"
                        disabled={isBusy || i === 0}
                        onClick={() => handleMove(tag, -1)}
                        aria-label={`Move ${tag.name} up`}
                        className="min-h-11 min-w-11 font-bold disabled:opacity-30"
                      >
                        ↑
                      </button>
                      <button
                        type="button"
                        disabled={isBusy || i === list.length - 1}
                        onClick={() => handleMove(tag, 1)}
                        aria-label={`Move ${tag.name} down`}
                        className="min-h-11 min-w-11 font-bold disabled:opacity-30"
                      >
                        ↓
                      </button>
                      <button type="button" onClick={() => open(tag)} className="link min-h-11 px-2">
                        Edit<span className="sr-only"> {tag.name}</span>
                      </button>
                    </li>
                  )
                )}
              </ul>
            </section>
          );
        })}
      </div>
    </div>
  );
}
