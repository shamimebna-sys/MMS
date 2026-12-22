"use client";

import { ChevronDown, Search, X } from "lucide-react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { parseExamGroupIds } from "@/lib/exam-groups";

type SelectOption = {
  value: string;
  label: string;
};

type MenuPos = {
  top: number;
  left: number;
  width: number;
  maxHeight: number;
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
  const [activeIndex, setActiveIndex] = useState<number>(-1);
  const [menuPos, setMenuPos] = useState<MenuPos | null>(null);
  const [portalTarget, setPortalTarget] = useState<Element | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const optionRefs = useRef<(HTMLLabelElement | null)[]>([]);

  const [prevDefaultValue, setPrevDefaultValue] = useState(defaultValue);
  if (defaultValue !== prevDefaultValue) {
    setPrevDefaultValue(defaultValue);
    setSelected(initialSelected);
  }

  useLayoutEffect(() => {
    if (!open) return;
    function place(event?: Event) {
      if (event?.type === "scroll" && event.target instanceof Node && menuRef.current?.contains(event.target)) {
        return;
      }
      const btn = triggerRef.current;
      if (!btn) return;
      const rect = btn.getBoundingClientRect();
      const spaceBelow = window.innerHeight - rect.bottom - 12;
      const spaceAbove = rect.top - 12;
      const openBelow = spaceBelow >= 180 || spaceBelow >= spaceAbove;
      const maxHeight = Math.max(140, Math.min(240, openBelow ? spaceBelow - 44 : spaceAbove - 44));
      const top = openBelow ? rect.bottom + 4 : Math.max(8, rect.top - maxHeight - 48);
      setMenuPos((prev) => {
        if (
          prev &&
          prev.top === top &&
          prev.left === rect.left &&
          prev.width === rect.width &&
          prev.maxHeight === maxHeight
        ) {
          return prev;
        }
        return {
          top,
          left: rect.left,
          width: rect.width,
          maxHeight,
        };
      });
    }
    const raf = requestAnimationFrame(() => place());
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const frame = requestAnimationFrame(() => {
      searchInputRef.current?.focus();
    });
    const onPointerDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (containerRef.current?.contains(target) || menuRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const normalizedOptions = useMemo(
    () =>
      options.map((opt) => ({
        value: opt.value,
        label: opt.label.trim() || `Group #${opt.value}`,
      })),
    [options],
  );

  const optionMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const opt of normalizedOptions) {
      map.set(opt.value, opt.label);
    }
    return map;
  }, [normalizedOptions]);

  const filteredOptions = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (!term) return normalizedOptions;
    return normalizedOptions.filter((opt) => opt.label.toLowerCase().includes(term));
  }, [normalizedOptions, query]);

  useEffect(() => {
    if (!open || activeIndex < 0) return;
    optionRefs.current[activeIndex]?.scrollIntoView({ block: "nearest" });
  }, [activeIndex, open]);

  const toggle = (value: string) => {
    setSelected((prev) =>
      prev.includes(value) ? prev.filter((item) => item !== value) : [...prev, value],
    );
  };

  const openMenu = () => {
    setPortalTarget(containerRef.current?.closest('[role="dialog"]') ?? document.body);
    setActiveIndex(filteredOptions.length > 0 ? 0 : -1);
    setOpen(true);
  };

  const closeMenu = () => {
    setActiveIndex(-1);
    setOpen(false);
  };

  const handleMenuKeyDown = (event: React.KeyboardEvent) => {
    if (!open) {
      if (event.key === "ArrowDown" || event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        openMenu();
      }
      return;
    }

    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (filteredOptions.length === 0) return;
      setActiveIndex((prev) => (prev + 1) % filteredOptions.length);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      if (filteredOptions.length === 0) return;
      setActiveIndex((prev) => (prev <= 0 ? filteredOptions.length - 1 : prev - 1));
    } else if (event.key === "Enter") {
      if (activeIndex >= 0 && activeIndex < filteredOptions.length) {
        event.preventDefault();
        toggle(filteredOptions[activeIndex].value);
      }
    } else if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      closeMenu();
      triggerRef.current?.focus();
    }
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
        ref={triggerRef}
        id={id}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => (open ? closeMenu() : openMenu())}
        onKeyDown={handleMenuKeyDown}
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
        <div className="mt-2 flex flex-wrap items-center gap-2">
          {selected.map((val) => (
            <span
              key={`chip-${name}-${val}`}
              className="inline-flex max-w-full shrink-0 items-center gap-1 whitespace-nowrap rounded-md border border-slate-200 bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-800"
            >
              <span className="truncate">{optionMap.get(val) ?? val}</span>
              <button
                type="button"
                aria-label={`Remove ${optionMap.get(val) ?? val}`}
                onClick={() => toggle(val)}
                className="shrink-0 rounded p-0.5 text-slate-500 hover:bg-slate-200 hover:text-slate-900"
              >
                <X className="h-3 w-3" aria-hidden />
              </button>
            </span>
          ))}
        </div>
      ) : null}

      {open && menuPos && portalTarget
        ? createPortal(
            <div
              ref={menuRef}
              role="listbox"
              aria-multiselectable="true"
              onClick={(e) => e.stopPropagation()}
              onMouseDown={(e) => e.stopPropagation()}
              onKeyDown={handleMenuKeyDown}
              style={{ top: menuPos.top, left: menuPos.left, width: menuPos.width }}
              className="pointer-events-auto fixed z-[150] rounded-lg border border-slate-200 bg-white shadow-xl"
            >
              <div className="flex items-center gap-1.5 border-b border-slate-100 px-2.5 py-2">
                <Search className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setActiveIndex(0);
                  }}
                  placeholder={searchPlaceholder}
                  className="w-full bg-transparent text-xs text-slate-900 outline-none placeholder:text-slate-400"
                />
                {selected.length > 0 ? (
                  <button
                    type="button"
                    onClick={() => setSelected([])}
                    className="shrink-0 rounded px-1.5 py-0.5 text-[11px] font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                  >
                    Clear
                  </button>
                ) : null}
              </div>
              <div
                style={{ maxHeight: menuPos.maxHeight }}
                onWheel={(e) => e.stopPropagation()}
                onTouchMove={(e) => e.stopPropagation()}
                className="max-h-60 overflow-y-auto overscroll-contain p-1"
              >
                {filteredOptions.length === 0 ? (
                  <p className="px-2.5 py-2 text-xs text-slate-500">No matching groups</p>
                ) : (
                  filteredOptions.map((opt, idx) => {
                    const checked = selected.includes(opt.value);
                    const active = idx === activeIndex;
                    return (
                      <label
                        key={`${name}-${opt.value}`}
                        ref={(el) => {
                          optionRefs.current[idx] = el;
                        }}
                        onMouseEnter={() => setActiveIndex(idx)}
                        className={[
                          "flex cursor-pointer items-center gap-2 rounded-md px-2.5 py-1.5 text-xs text-slate-800 hover:bg-slate-50",
                          active ? "bg-slate-100" : "",
                        ]
                          .filter(Boolean)
                          .join(" ")}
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
            </div>,
            portalTarget,
          )
        : null}
    </div>
  );
}
