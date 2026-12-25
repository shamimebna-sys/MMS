"use client";

import { Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition, type CSSProperties, type ReactNode } from "react";

export function LiveSearchForm({
  action,
  initialQuery,
  placeholder,
  ariaLabel = "Search",
  className = "listing-toolbar",
  searchWrapClassName = "listing-search",
  searchWrapStyle,
  inputClassName = "listing-field",
  showIcon = true,
  inputType = "text",
  debounceMs = 300,
  defaultSize = 10,
  children,
}: {
  action: string;
  initialQuery: string;
  placeholder: string;
  ariaLabel?: string;
  className?: string;
  searchWrapClassName?: string;
  searchWrapStyle?: CSSProperties;
  inputClassName?: string;
  showIcon?: boolean;
  inputType?: "text" | "search";
  debounceMs?: number;
  defaultSize?: number;
  children?: ReactNode;
}) {
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [prevInitialQuery, setPrevInitialQuery] = useState(initialQuery);
  const [query, setQuery] = useState(initialQuery);
  const [, startTransition] = useTransition();

  if (initialQuery !== prevInitialQuery) {
    setPrevInitialQuery(initialQuery);
    setQuery(initialQuery);
  }

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  function buildTargetHref(overrideQ?: string): string {
    const params = new URLSearchParams();
    if (formRef.current) {
      const fd = new FormData(formRef.current);
      for (const [key, raw] of fd.entries()) {
        if (typeof raw !== "string") continue;
        const val = key === "q" && overrideQ !== undefined ? overrideQ.trim() : raw.trim();
        if (!val) continue;
        if (key === "page" && val === "1") continue;
        if (key === "size" && Number(val) === defaultSize) continue;
        params.set(key, val);
      }
    }
    const qs = params.toString();
    return qs ? `${action}?${qs}` : action;
  }

  function navigateNow(overrideQ?: string) {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    const href = buildTargetHref(overrideQ);
    startTransition(() => {
      router.replace(href, { scroll: false });
    });
  }

  function scheduleNavigate(overrideQ?: string) {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      const href = buildTargetHref(overrideQ);
      startTransition(() => {
        router.replace(href, { scroll: false });
      });
    }, debounceMs);
  }

  return (
    <form
      ref={formRef}
      action={action}
      className={className}
      onSubmit={(e) => {
        e.preventDefault();
        navigateNow(query);
      }}
      onChange={(e) => {
        const target = e.target as HTMLElement;
        if (target instanceof HTMLSelectElement) {
          navigateNow();
        } else if (target instanceof HTMLInputElement && target.name !== "q") {
          scheduleNavigate();
        }
      }}
    >
      <label className={searchWrapClassName} style={searchWrapStyle}>
        <span className="sr-only">{ariaLabel}</span>
        {showIcon ? <Search className="listing-search-icon" /> : null}
        <input
          name="q"
          type={inputType}
          value={query}
          onChange={(e) => {
            const next = e.target.value;
            setQuery(next);
            scheduleNavigate(next);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              navigateNow(query);
            } else if (e.key === "Escape" && query) {
              e.preventDefault();
              setQuery("");
              navigateNow("");
            }
          }}
          placeholder={placeholder}
          className={inputClassName}
          aria-label={ariaLabel}
        />
      </label>
      {children}
    </form>
  );
}
