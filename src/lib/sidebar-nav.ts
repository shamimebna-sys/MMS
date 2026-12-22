export type SidebarNavGroup = {
  title: string;
  items: Array<{ href: string; label: string; badge?: number }>;
};

const RECORD_SLUG_ALIASES: Record<string, string> = {
  companies: "companiers",
  agencies: "agenciers",
  agencys: "agenciers",
};

/**
 * Normalizes a navigation path for active-route comparison:
 * - strips query/hash fragments and trailing slashes (except "/")
 * - normalizes `/records/<slug>` so hyphen/underscore variants and known aliases match
 */
export function normalizeNavPath(rawPath: string): string {
  const withoutQuery = rawPath.split(/[?#]/, 1)[0] ?? "";
  let trimmed = withoutQuery.trim();
  if (!trimmed) return "/";
  if (!trimmed.startsWith("/")) trimmed = `/${trimmed}`;
  while (trimmed.length > 1 && trimmed.endsWith("/")) {
    trimmed = trimmed.slice(0, -1);
  }
  const parts = trimmed.split("/");
  if (parts[1]?.toLowerCase() === "records" && parts[2]) {
    const slug = parts[2].toLowerCase().replace(/_/g, "-");
    parts[1] = "records";
    parts[2] = RECORD_SLUG_ALIASES[slug] ?? slug;
    return parts.join("/");
  }
  return trimmed;
}

export function matchesNavPath(pathname: string, href: string): boolean {
  const path = normalizeNavPath(pathname);
  const target = normalizeNavPath(href);
  if (target === "/") return path === "/";
  return path === target || path.startsWith(`${target}/`);
}

export function isNavItemActive(pathname: string, href: string, allHrefs: string[]): boolean {
  if (!matchesNavPath(pathname, href)) return false;
  const targetLen = normalizeNavPath(href).length;
  return !allHrefs.some((other) => normalizeNavPath(other).length > targetLen && matchesNavPath(pathname, other));
}

export function isSingleItemGroup(group: SidebarNavGroup): boolean {
  return group.items.length === 1 && group.items[0]?.label === group.title;
}

/**
 * Returns the title of the collapsible (multi-item) sidebar group that contains
 * the currently active route, or `null` if the active route is standalone / unmatched.
 */
export function findActiveGroupTitle(
  pathname: string,
  groups: SidebarNavGroup[],
  allHrefs: string[],
): string | null {
  for (const group of groups) {
    if (isSingleItemGroup(group)) continue;
    if (group.items.some((item) => isNavItemActive(pathname, item.href, allHrefs))) {
      return group.title;
    }
  }
  return null;
}
