import Link from "next/link";
import type { ReactNode } from "react";
import { statusTone } from "@/components/records/listing";
import { PageBoundaryButton, PageJump } from "@/components/records/page-jump";

export function savedNotice(title: string, saved?: string): string | null {
  if (saved === "created") return `${title} created successfully.`;
  if (saved === "updated") return `${title} updated successfully.`;
  if (saved === "1" || saved === "true") return `${title} saved successfully.`;
  return null;
}

export function ListingShell({
  title,
  description,
  action,
  notice,
  toolbar,
  count,
  footer,
  embedded = false,
  children,
}: {
  title: string;
  description: string;
  action?: ReactNode;
  notice?: ReactNode;
  toolbar: ReactNode;
  count: ReactNode;
  footer?: ReactNode;
  embedded?: boolean;
  children: ReactNode;
}) {
  return (
    <section className={embedded ? "listing listing-embedded" : "listing"}>
      <div className="listing-header">
        <div className="min-w-0">
          <h1 className="listing-title">{title}</h1>
          <p className="listing-desc">{description}</p>
        </div>
        {action ? <div className="listing-actions">{action}</div> : null}
      </div>
      {notice}
      {toolbar}
      <p className="listing-count">{count}</p>
      <div className="listing-table-wrap">
        {children}
        {footer ? <div className="listing-pager">{footer}</div> : null}
      </div>
    </section>
  );
}

export function StatusPill({ value }: { value: string }) {
  const text = value.trim();
  const tone = statusTone(text);
  if (!tone) return <span className="listing-muted-text">{text || "—"}</span>;
  return <span className={`listing-badge listing-badge-${tone}`}>{text}</span>;
}

export function ListingPager({
  page,
  pages,
  previousHref,
  nextHref,
  jump,
}: {
  page: number;
  pages?: number | null;
  previousHref?: string | null;
  nextHref?: string | null;
  jump?: ReactNode;
}) {
  const known = pages != null && pages > 0;
  return (
    <>
      <span className="listing-pager-meta">{known ? `Page ${page} of ${pages}` : `Page ${page}`}</span>
      <div className="listing-pager-controls">
        {known && pages > 1 ? <PageBoundaryButton direction="first" page={page} pages={pages} /> : null}
        {previousHref ? (
          <Link href={previousHref} className="listing-btn">
            Previous
          </Link>
        ) : null}
        <span className="listing-page-chip">{known ? `${page} / ${pages}` : page}</span>
        {nextHref ? (
          <Link href={nextHref} className="listing-btn">
            Next
          </Link>
        ) : null}
        {known && pages > 1 ? <PageBoundaryButton direction="last" page={page} pages={pages} /> : null}
        {jump ?? (known && pages > 1 ? <PageJump page={page} pages={pages} /> : null)}
      </div>
    </>
  );
}
