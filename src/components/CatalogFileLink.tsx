import { catalogKindFromPath, catalogLabel, catalogUrlFromFields, type CatalogKind } from "@/lib/driveLinks";

export default function CatalogFileLink({
  path, name, fields, fallback,
}: {
  path: string | null | undefined;
  name: string;
  fields: Array<string | null | undefined>;
  fallback?: React.ReactNode;
}) {
  const kind = catalogKindFromPath(path);
  const href = catalogUrlFromFields(kind, fields);
  if (!kind || !href) return <>{fallback ?? name}</>;
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className="font-medium text-bronze-deep underline decoration-bronze/40 underline-offset-4">
      {name} <span className="font-normal text-mut">({catalogLabel(kind)})</span>
    </a>
  );
}

export function catalogKind(path: string | null | undefined): CatalogKind | null {
  return catalogKindFromPath(path);
}

/** Signed storage URL, catalog Drive/OneDrive link, or the attach/missing fallback. */
export function ModuleFileLink({
  path, name, fields, signedUrl, missing,
}: {
  path: string | null | undefined;
  name: string;
  fields: Array<string | null | undefined>;
  signedUrl: string | null | undefined;
  missing: React.ReactNode;
}) {
  if (catalogKindFromPath(path)) {
    return <CatalogFileLink path={path} name={name} fields={fields} fallback={<span className="text-mut">Catalog link missing</span>} />;
  }
  if (signedUrl) {
    return <a className="mt-2 inline-block font-medium text-bronze-deep underline decoration-bronze/40 underline-offset-4" href={signedUrl} target="_blank" rel="noopener noreferrer">Open {name}</a>;
  }
  return <>{missing}</>;
}
