export const DOC_PAGE_SIZE = 25;

export type FilterableDoc = {
  name: string;
  category: string;
  holder: string;
  holder_id: string | null;
  number: string | null;
  file_name: string | null;
  issuer: string | null;
  notes: string | null;
  expires_on: string | null;
  path: string | null;
  days_left?: number | null;
};

function daysLeft(expires: string | null) {
  if (!expires) return null;
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles" }).format(new Date());
  return Math.round((Date.parse(expires + "T00:00:00Z") - Date.parse(today + "T00:00:00Z")) / 864e5);
}

export type DocExpiryFilter = "all" | "expired" | "soon" | "current" | "none";
export type DocHolderFilter = "all" | "company" | "crew";

export type DocSort = "expiry" | "name" | "category" | "holder";

export type DocFilters = {
  q: string;
  category: string;
  expiry: DocExpiryFilter;
  holder: DocHolderFilter;
  missingOnly: boolean;
};

export function matchesDocQuery(doc: FilterableDoc, q: string) {
  const needle = q.trim().toLowerCase();
  if (!needle) return true;
  return [doc.name, doc.category, doc.holder, doc.number, doc.file_name, doc.issuer, doc.notes]
    .filter(Boolean)
    .join(" ")
    .toLowerCase()
    .includes(needle);
}

export function matchesExpiry(expiresOn: string | null, expiry: DocExpiryFilter) {
  if (expiry === "all") return true;
  const left = daysLeft(expiresOn);
  if (expiry === "none") return left == null;
  if (left == null) return false;
  if (expiry === "expired") return left < 0;
  if (expiry === "soon") return left >= 0 && left <= 30;
  return left > 30;
}

export function filterCompanyDocs<T extends FilterableDoc>(docs: T[], filters: DocFilters) {
  return docs.filter((doc) => {
    if (!matchesDocQuery(doc, filters.q)) return false;
    if (filters.category && doc.category !== filters.category) return false;
    if (filters.holder === "company" && doc.holder_id) return false;
    if (filters.holder === "crew" && !doc.holder_id) return false;
    if (filters.missingOnly && doc.path) return false;
    if (doc.days_left !== undefined) {
      const left = doc.days_left;
      if (filters.expiry === "all") return true;
      if (filters.expiry === "none") return left == null;
      if (left == null) return false;
      if (filters.expiry === "expired") return left < 0;
      if (filters.expiry === "soon") return left >= 0 && left <= 30;
      return left > 30;
    }
    return matchesExpiry(doc.expires_on, filters.expiry);
  });
}

export function sortCompanyDocs<T extends FilterableDoc>(docs: T[], sort: DocSort) {
  const copy = [...docs];
  copy.sort((a, b) => {
    if (sort === "name") return a.name.localeCompare(b.name);
    if (sort === "category") return a.category.localeCompare(b.category) || a.name.localeCompare(b.name);
    if (sort === "holder") return a.holder.localeCompare(b.holder) || a.name.localeCompare(b.name);
    const aDays = a.days_left !== undefined ? a.days_left : daysLeft(a.expires_on);
    const bDays = b.days_left !== undefined ? b.days_left : daysLeft(b.expires_on);
    if (aDays == null && bDays == null) return a.name.localeCompare(b.name);
    if (aDays == null) return 1;
    if (bDays == null) return -1;
    return aDays - bDays || a.name.localeCompare(b.name);
  });
  return copy;
}

export function paginateDocs<T>(items: T[], page: number, size = DOC_PAGE_SIZE) {
  const pages = Math.max(1, Math.ceil(items.length / size) || 1);
  const current = Math.min(Math.max(1, page), pages);
  const start = (current - 1) * size;
  return {
    page: current,
    pages,
    total: items.length,
    from: items.length ? start + 1 : 0,
    to: Math.min(start + size, items.length),
    rows: items.slice(start, start + size),
  };
}
