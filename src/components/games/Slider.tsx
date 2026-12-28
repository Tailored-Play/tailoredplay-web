"use client";

/** One or two thumbs on a line. Values are positions, and `text` says what they mean. */
export function Slider({
  label,
  text,
  max,
  values,
  names,
  onChange,
  min = 0,
  track = "bg-surface",
}: {
  label: string;
  text: string;
  max: number;
  /** One position, or a start and an end. */
  values: number[];
  /** What a screen reader calls each thumb, and its value. */
  names: Array<[name: string, value: string]>;
  onChange: (values: number[]) => void;
  min?: number;
  /** The colour of the empty part, which must differ from what is behind it. */
  track?: string;
}) {
  const isPair = values.length === 2;
  const from = isPair ? values[0] : min;
  const to = values[values.length - 1];
  const place = (value: number) => ((value - min) / (max - min)) * 100;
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
        <div className={`absolute inset-x-0 top-3 h-2 rounded-full ${track}`} />
        <div
          className="absolute top-3 h-2 rounded-full bg-play"
          style={{ left: `${place(from)}%`, right: `${100 - place(to)}%` }}
        />
        {values.map((value, i) => (
          <input
            key={i}
            type="range"
            min={min}
            max={max}
            value={value}
            aria-label={names[i][0]}
            aria-valuetext={names[i][1]}
            onChange={(e) => change(i, Number(e.target.value))}
            // Where both thumbs meet on the right, the first one must stay reachable
            className={`slider ${isPair && i === 0 && place(from) > 50 ? "z-10" : ""}`}
          />
        ))}
      </div>
    </div>
  );
}
