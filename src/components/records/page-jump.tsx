"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { buildPageJumpHref, clampPageNumber } from "@/components/records/listing";

export function PageJump({
  page,
  pages,
  basePath,
  preservedParams,
}: {
  page: number;
  pages: number;
  basePath: string;
  preservedParams: Record<string, string | undefined>;
}) {
  const router = useRouter();
  const [value, setValue] = useState(String(page));

  useEffect(() => {
    setValue(String(page));
  }, [page]);

  if (pages <= 1) return null;

  return (
    <form
      className="inline-flex items-center gap-1.5"
      onSubmit={(event) => {
        event.preventDefault();
        const target = clampPageNumber(value, pages);
        if (target == null) return;
        setValue(String(target));
        const href = buildPageJumpHref(basePath, preservedParams, target);
        router.push(href);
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
