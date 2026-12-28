"use client";

import { TAG_CATEGORIES } from "@/lib/game-sheet";
import { GameTag, TagCategory } from "@/types/database";

/** The tags of one game. */
export function TagPicker({
  tags,
  chosen,
  onChange,
}: {
  tags: GameTag[];
  chosen: string[];
  onChange: (chosen: string[]) => void;
}) {
  const toggle = (slug: string) =>
    onChange(chosen.includes(slug) ? chosen.filter((s) => s !== slug) : [...chosen, slug].sort());
  const gone = chosen.filter((slug) => !tags.some((tag) => tag.slug === slug));
  const groups = [
    ...(Object.keys(TAG_CATEGORIES) as TagCategory[]).map((id) => ({
      id: id as string,
      name: TAG_CATEGORIES[id],
      tags: tags.filter((tag) => tag.category === id),
    })),
    { id: "gone", name: "Deleted tags, take them out", tags: gone.map((slug) => ({ slug, name: slug })) },
  ].filter((group) => group.tags.length);

  return (
    <section className="card space-y-4">
      <h3 className="text-xl">Tags</h3>
      {groups.length === 0 && <p className="text-ink-soft">There are no tags yet. Add some in the Tags section.</p>}
      {groups.map((group) => (
        <fieldset key={group.id}>
          <legend className="field-label">{group.name}</legend>
          <div className="flex flex-wrap gap-2">
            {group.tags.map((tag) => {
              const isChosen = chosen.includes(tag.slug);
              return (
                <button
                  key={tag.slug}
                  type="button"
                  aria-pressed={isChosen}
                  onClick={() => toggle(tag.slug)}
                  className={`btn btn-small ${isChosen ? "btn-ink" : ""}`}
                >
                  {tag.name}
                </button>
              );
            })}
          </div>
        </fieldset>
      ))}
    </section>
  );
}
