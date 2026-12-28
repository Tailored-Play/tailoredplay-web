"use client";

import React from "react";

export function Text({
  label,
  value,
  onChange,
  rows,
  ...input
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  rows?: number;
  required?: boolean;
  pattern?: string;
  title?: string;
  maxLength?: number;
  type?: string;
}) {
  return (
    <label className="field-label">
      {label}
      {rows ? (
        <textarea
          rows={rows}
          maxLength={input.maxLength}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="field mt-1 font-normal"
        />
      ) : (
        <input {...input} value={value} onChange={(e) => onChange(e.target.value)} className="field mt-1 font-normal" />
      )}
    </label>
  );
}

export function Count({
  label,
  value,
  min,
  max,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max?: number;
  onChange: (value: number) => void;
}) {
  return (
    <label className="field-label">
      {label}
      <input
        type="number"
        required
        min={min}
        max={max}
        value={Number.isNaN(value) ? "" : value}
        onChange={(e) => onChange(e.target.valueAsNumber)}
        className="field mt-1 font-normal"
      />
    </label>
  );
}

export function Check({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="flex min-h-11 items-center gap-2.5 font-semibold">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="h-6 w-6 accent-play"
      />
      {label}
    </label>
  );
}

export function Choice<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: Record<T, string>;
  onChange: (value: T) => void;
}) {
  return (
    <label className="field-label">
      {label}
      <select value={value} onChange={(e) => onChange(e.target.value as T)} className="field mt-1 font-normal">
        {(Object.entries(options) as Array<[T, string]>).map(([id, name]) => (
          <option key={id} value={id}>
            {name}
          </option>
        ))}
      </select>
    </label>
  );
}

export function FileButton({
  label,
  accept,
  multiple,
  disabled,
  className = "",
  onFiles,
}: {
  label: string;
  accept: string;
  multiple?: boolean;
  disabled?: boolean;
  className?: string;
  onFiles: (files: File[]) => void;
}) {
  return (
    <label
      className={`btn relative focus-within:outline-3 focus-within:outline-offset-3 focus-within:outline-link ${disabled ? "opacity-55" : ""} ${className}`}
    >
      {label}
      <input
        type="file"
        accept={accept}
        multiple={multiple}
        disabled={disabled}
        onChange={(e) => {
          const files = [...(e.target.files ?? [])];
          // The same file can be chosen again after fixing it
          e.target.value = "";
          if (files.length) onFiles(files);
        }}
        className="absolute inset-0 cursor-pointer opacity-0"
      />
    </label>
  );
}

/** What just happened, or everything that is wrong. */
export function Status({ message, problems = [] }: { message: string | null; problems?: string[] }) {
  return (
    <div role="status">
      {message && (
        <div className="rounded-2xl bg-sun px-4 py-3 font-semibold">
          <p>{message}</p>
          {problems.length > 0 && (
            <ul className="mt-2 list-disc pl-5 font-normal">
              {problems.map((problem) => (
                <li key={problem}>{problem}</li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
