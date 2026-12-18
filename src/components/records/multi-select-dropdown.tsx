"use client";

import { ChevronDown, Search, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { parseExamGroupIds } from "@/lib/exam-groups";

type SelectOption = {
  value: string;
  label: string;
};

export function MultiSelectDropdown({
  id,
  name,
  options,
  defaultValue,
  required = false,
  placeholder = "Select groups...",
  searchPlaceholder = "Search groups...",
}: {
  id: string;
  name: string;
  options: SelectOption[];
  defaultValue?: string;
  required?: boolean;
  placeholder?: string;
  searchPlaceholder?: string;
}) {
  const initialSelected = useMemo(() => parseExamGroupIds(defaultValue), [defaultValue]);
  const [selected, setSelected] = useState<string[]>(initialSelected);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setSelected(initialSelected);
  }, [initialSelected]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const optionMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const opt of options) {
      map.set(opt.value, opt.label);
    }
    return map;
  }, [options]);

  const filteredOptions = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (!term) return options;
    return options.filter((opt) => opt.label.toLowerCase().includes(term));
  }, [options, query]);

  const toggle = (value: string) => {
    setSelected((prev) =>
      prev.includes(value) ? prev.filter((item) => item !== value) : [...prev, value],
    );
  };

  return (
    <div ref={containerRef} className="relative">
      {selected.map((val) => (
        <input key={`hidden-${name}-${val}`} type="hidden" name={name} value={val} />
      ))}
      {required && selected.length === 0 ? (
        <input
          tabIndex={-1}
          aria-hidden="true"
          required
          value=""
          onChange={() => {}}
          className="pointer-events-none absolute inset-x-0 bottom-0 h-0 w-full opacity-0"
        />
      ) : null}

      <button
        id={id}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        className="control flex min-h-[2.375rem] w-full items-center justify-between gap-2 text-left"
      >
        <span className="truncate text-sm">
          {selected.length === 0
            ? placeholder
            : selected.length === 1
              ? optionMap.get(selected[0]) ?? selected[0]
              : `${selected.length} groups selected`}
        </span>
        <ChevronDown className="h-4 w-4 shrink-0 text-slate-500" aria-hidden />
      </button>

      {selected.length > 0 ? (
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          {selected.map((val) => (
            <span
              key={`chip-${name}-${val}`}
              className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-800"
            >
              <span>{optionMap.get(val) ?? val}</span>
              <button
                type="button"
                aria-label={`Remove ${optionMap.get(val) ?? val}`}
                onClick={() => toggle(val)}
                className="rounded p-0.5 text-slate-500 hover:bg-slate-200 hover:text-slate-900"
              >
                <X className="h-3 w-3" aria-hidden />
              </button>
            </span>
          ))}
        </div>
      ) : null}

      {open ? (
        <div
          role="listbox"
          aria-multiselectable="true"
          className="absolute left-0 right-0 z-30 mt-1 rounded-lg border border-slate-200 bg-white shadow-lg"
        >
          <div className="flex items-center gap-1.5 border-b border-slate-100 px-2.5 py-2">
            <Search className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={searchPlaceholder}
              className="w-full bg-transparent text-xs text-slate-900 outline-none placeholder:text-slate-400"
            />
          </div>
          <div className="max-h-52 overflow-y-auto p-1">
            {filteredOptions.length === 0 ? (
              <p className="px-2.5 py-2 text-xs text-slate-500">No matching groups</p>
            ) : (
              filteredOptions.map((opt) => {
                const checked = selected.includes(opt.value);
                return (
                  <label
                    key={`${name}-${opt.value}`}
                    className="flex cursor-pointer items-center gap-2 rounded-md px-2.5 py-1.5 text-xs text-slate-800 hover:bg-slate-50"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggle(opt.value)}
                      className="h-3.5 w-3.5 rounded border-slate-300 text-slate-900"
                    />
                    <span className="truncate">{opt.label}</span>
                  </label>
                );
              })
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
