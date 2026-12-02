"use client";

import { Eye, Pencil, Trash2 } from "lucide-react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { deleteBreadFormAction } from "@/app/(workspace)/records/actions";

export function RowActions({
  slug,
  id,
  canEdit,
  canDelete,
  canView = true,
  extra = [],
  appearance = "labels",
}: {
  slug: string;
  id: number;
  canEdit: boolean;
  canDelete: boolean;
  canView?: boolean;
  extra?: Array<{ href: string; label: string }>;
  appearance?: "labels" | "icons";
}) {
  const pathname = usePathname();
  const search = useSearchParams();
  const editHref = (() => {
    if (slug === "candidates" || slug === "candidate") return `/records/candidates/${id}`;
    const params = new URLSearchParams(search.toString());
    params.delete("create");
    params.delete("error");
    params.delete("invoice");
    params.set("edit", String(id));
    return `${pathname}?${params.toString()}`;
  })();
  const icons = appearance === "icons";
  const viewClass = icons
    ? "listing-icon-btn listing-icon-btn-view"
    : "inline-flex h-7 items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 text-[11.5px] font-medium text-emerald-700 transition-colors hover:border-emerald-300 hover:bg-emerald-100 hover:text-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/40 dark:border-emerald-800/70 dark:bg-emerald-950/40 dark:text-emerald-300 dark:hover:border-emerald-700 dark:hover:bg-emerald-900/60 dark:hover:text-emerald-200";
  const editClass = icons
    ? "listing-icon-btn listing-icon-btn-edit"
    : "inline-flex h-7 items-center gap-1 rounded-md border border-blue-200 bg-blue-50 px-2 text-[11.5px] font-medium text-blue-700 transition-colors hover:border-blue-300 hover:bg-blue-100 hover:text-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 dark:border-blue-800/70 dark:bg-blue-950/40 dark:text-blue-300 dark:hover:border-blue-700 dark:hover:bg-blue-900/60 dark:hover:text-blue-200";
  const extraClass = icons
    ? "listing-btn listing-btn-sm"
    : "inline-flex h-7 items-center rounded-md border border-border bg-card px-2 text-[11.5px] font-medium text-foreground/70 transition-colors hover:bg-background hover:text-foreground";
  const deleteClass = icons
    ? "listing-icon-btn listing-icon-btn-danger"
    : "inline-flex h-7 items-center gap-1 rounded-md border border-red-200 bg-red-50 px-2 text-[11.5px] font-medium text-red-700 transition-colors hover:border-red-300 hover:bg-red-100 hover:text-red-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500/40 disabled:pointer-events-none disabled:opacity-50 dark:border-red-800/70 dark:bg-red-950/40 dark:text-red-300 dark:hover:border-red-700 dark:hover:bg-red-900/60 dark:hover:text-red-200";

  const isTeacher = slug === "teachers" || slug === "teacher";

  return (
    <div className={icons ? "listing-row-actions" : "flex items-center gap-1"}>
      {isTeacher
        ? extra.map((item) => (
            <Link key={item.label} href={item.href} className={extraClass}>
              {item.label}
            </Link>
          ))
        : null}

      {canView && !isTeacher ? (
        <Link href={`/records/${slug}/${id}`} className={viewClass} aria-label="View" title="View">
          <Eye className="h-3.5 w-3.5" />
          {icons ? <span className="sr-only">View</span> : <span>View</span>}
        </Link>
      ) : null}

      {canEdit ? (
        <Link href={editHref} scroll={false} className={editClass} aria-label="Edit" title="Edit">
          <Pencil className="h-3.5 w-3.5" />
          {icons ? <span className="sr-only">Edit</span> : <span>Edit</span>}
        </Link>
      ) : null}

      {!isTeacher
        ? extra.map((item) => (
            <Link key={item.label} href={item.href} className={extraClass}>
              {item.label}
            </Link>
          ))
        : null}

      {canDelete ? (
        <form action={deleteBreadFormAction} className="inline-flex">
          <input type="hidden" name="slug" value={slug} />
          <input type="hidden" name="id" value={id} />
          <button
            type="submit"
            className={deleteClass}
            aria-label="Delete"
            title="Delete"
            onClick={(event) => {
              if (!window.confirm("Are you sure you want to delete this?")) event.preventDefault();
            }}
          >
            <Trash2 className="h-3.5 w-3.5" />
            {icons ? <span className="sr-only">Delete</span> : <span>Delete</span>}
          </button>
        </form>
      ) : null}
    </div>
  );
}
