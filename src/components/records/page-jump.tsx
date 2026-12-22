"use client";

import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { buildPageJumpHref, clampPageNumber } from "@/components/records/listing";

function resolveJumpHref(
  target: number,
  fallbackPathname: string,
  basePath?: string,
  preservedParams?: Record<string, string | undefined>,
): string {
  if (basePath && preservedParams) {
    return buildPageJumpHref(basePath, preservedParams, target);
  }
  const params = new URLSearchParams(typeof window !== "undefined" ? window.location.search : "");
  params.delete("page");
  if (target > 1) params.set("page", String(target));
  const qs = params.toString();
  const path = basePath || fallbackPathname || "/";
  return `${path}${qs ? `?${qs}` : ""}`;
}

export function PageBoundaryButton({
  direction,
  page,
  pages,
  basePath,
  preservedParams,
}: {
  direction: "first" | "last";
  page: number;
  pages: number;
  basePath?: string;
  preservedParams?: Record<string, string | undefined>;
}) {
  const router = useRouter();
  const pathname = usePathname();
  if (pages <= 1) return null;

  const isFirst = direction === "first";
  const disabled = isFirst ? page <= 1 : page >= pages;
  const target = isFirst ? 1 : pages;
  const label = isFirst ? "First" : "Last";

  return (
    <button
      type="button"
      disabled={disabled}
      aria-disabled={disabled || undefined}
      onClick={() => {
        if (disabled) return;
        router.push(resolveJumpHref(target, pathname, basePath, preservedParams));
      }}
      className={disabled ? "listing-btn cursor-not-allowed opacity-50" : "listing-btn"}
    >
      {label}
    </button>
  );
}

export function PageJump({
  page,
  pages,
  basePath,
  preservedParams,
}: {
  page: number;
  pages: number;
  basePath?: string;
  preservedParams?: Record<string, string | undefined>;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [prevPage, setPrevPage] = useState(page);
  const [value, setValue] = useState(String(page));

  if (page !== prevPage) {
    setPrevPage(page);
    setValue(String(page));
  }

  if (pages <= 1) return null;

  function jumpToInput(onlyIfChanged: boolean) {
    const target = clampPageNumber(value, pages);
    if (target == null) {
      setValue(String(page));
      return;
    }
    setValue(String(target));
    if (onlyIfChanged && target === page) return;
    router.push(resolveJumpHref(target, pathname, basePath, preservedParams));
  }

  return (
    <form
      className="inline-flex items-center gap-1.5"
      onSubmit={(event) => {
        event.preventDefault();
        jumpToInput(false);
      }}
    >
      <label className="sr-only" htmlFor="listing-page-jump">
        Go to page
      </label>
      <input
        id="listing-page-jump"
        type="number"
        inputMode="numeric"
        min={1}
        max={pages}
        value={value}
        onChange={(event) => setValue(event.target.value)}
        onBlur={() => jumpToInput(true)}
        placeholder="Page"
        aria-label={`Go to page (1 to ${pages})`}
        className="listing-field w-16 px-2 text-center tabular-nums"
      />
      <button type="submit" className="listing-btn">
        Go
      </button>
    </form>
  );
}
