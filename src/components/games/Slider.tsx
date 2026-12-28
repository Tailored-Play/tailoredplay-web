"use client";

/** One or two thumbs on a line. Values are positions, and `text` says what they mean. */
export function Slider({
  label,
  text,
  max,
  values,
  names,
  onChange,
}: {
  label: string;
  text: string;
  max: number;
  /** One position, or a start and an end. */
  values: number[];
  /** What a screen reader calls each thumb, and its value. */
  names: Array<[name: string, value: string]>;
  onChange: (values: number[]) => void;
}) {
  const isPair = values.length === 2;
  const from = isPair ? values[0] : 0;
  const to = values[values.length - 1];
  const change = (thumb: number, value: number) => {
    if (!isPair) return onChange([value]);
    // The thumbs can meet, but not cross
    onChange(thumb === 0 ? [Math.min(value, to), to] : [from, Math.max(value, from)]);
  };

  return (
    <div role="group" aria-label={label}>
      <p className="flex items-baseline justify-between gap-3" aria-hidden="true">
        <span className="text-[0.9375rem] font-semibold">{label}</span>
        <span className="font-display text-lg font-bold">{text}</span>
      </p>
      <div className="relative mt-1 h-8">
        <div className="absolute inset-x-0 top-3 h-2 rounded-full bg-surface" />
        <div
          className="absolute top-3 h-2 rounded-full bg-play"
          style={{ left: `${(from / max) * 100}%`, right: `${100 - (to / max) * 100}%` }}
        />
        {values.map((value, i) => (
          <input
            key={i}
            type="range"
            min={0}
            max={max}
            value={value}
            aria-label={names[i][0]}
            aria-valuetext={names[i][1]}
            onChange={(e) => change(i, Number(e.target.value))}
            // Where both thumbs meet on the right, the first one must stay reachable
            className={`slider ${isPair && i === 0 && from > max / 2 ? "z-10" : ""}`}
          />
        ))}
      </div>
    </div>
  );
}
