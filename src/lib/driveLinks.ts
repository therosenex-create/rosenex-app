/** Catalog-only Drive / OneDrive files. The URL lives in a text field; nothing is stored in Supabase. */

const DRIVE_HOSTS = new Set(["drive.google.com", "docs.google.com"]);
const ONEDRIVE_HOSTS = new Set(["1drv.ms"]);

export type CatalogKind = "drive" | "onedrive";

export function catalogKindFromPath(path: string | null | undefined): CatalogKind | null {
  if (!path) return null;
  if (path.includes("/drive-link/") || path.startsWith("drive-link/")) return "drive";
  if (path.includes("/onedrive-link/") || path.startsWith("onedrive-link/")) return "onedrive";
  return null;
}

export function isStoredObjectPath(path: string | null | undefined): path is string {
  return !!path && catalogKindFromPath(path) == null;
}

function allowedHost(hostname: string) {
  const host = hostname.toLowerCase();
  return DRIVE_HOSTS.has(host) || ONEDRIVE_HOSTS.has(host) || host.endsWith(".sharepoint.com");
}

/** Accept only https URLs on the Drive / OneDrive / SharePoint hosts. */
export function allowedCatalogUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  try {
    const url = new URL(raw.trim());
    if (url.protocol !== "https:") return null;
    if (url.username || url.password) return null;
    if (!allowedHost(url.hostname)) return null;
    return url.toString();
  } catch {
    return null;
  }
}

function firstAllowedUrl(text: string): string | null {
  const matches = text.match(/https:\/\/[^\s<>"']+/gi) ?? [];
  for (const candidate of matches) {
    const cleaned = candidate.replace(/[),.;]+$/, "");
    const ok = allowedCatalogUrl(cleaned);
    if (ok) return ok;
  }
  return null;
}

/** Pull a catalog URL out of a description or notes field. */
export function catalogUrlFromText(text: string | null | undefined, kind?: CatalogKind | null): string | null {
  if (!text) return null;
  const markers = kind === "onedrive"
    ? ["Open in OneDrive: "]
    : kind === "drive"
      ? ["Open in Drive: "]
      : ["Open in Drive: ", "Open in OneDrive: "];
  for (const marker of markers) {
    const at = text.indexOf(marker);
    if (at >= 0) {
      const token = text.slice(at + marker.length).trim().split(/\s/)[0] ?? "";
      const ok = allowedCatalogUrl(token.replace(/[),.;]+$/, ""));
      if (ok) return ok;
    }
  }
  return firstAllowedUrl(text);
}

export function catalogUrlFromFields(
  kind: CatalogKind | null,
  fields: Array<string | null | undefined>,
): string | null {
  if (!kind) return null;
  for (const field of fields) {
    const url = catalogUrlFromText(field, kind);
    if (url) return url;
  }
  return null;
}

export function catalogLabel(kind: CatalogKind) {
  return kind === "drive" ? "Drive" : "OneDrive";
}
