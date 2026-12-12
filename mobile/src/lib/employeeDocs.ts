// Personal documents the employee uploads. The same filename and SSN rules
// are enforced in migration 0010. Pay files are not uploaded here.

export const PERSONAL_DOC_CATEGORIES = ['Certification', 'Identification', 'Form'] as const;
export type PersonalDocCategory = (typeof PERSONAL_DOC_CATEGORIES)[number];

const SSN = /^[0-9]{3}-?[0-9]{2}-?[0-9]{4}$/;

export function looksLikeSsn(value: string): boolean {
  return SSN.test(value.trim());
}

export function employeeDocFileName(name: string): string {
  const cleaned = name.trim().replace(/[^A-Za-z0-9._-]/g, '_').replace(/^\.+/, '').slice(0, 120);
  return cleaned || 'document';
}

export function employeeDocPath(ownerId: string, docId: string, fileName: string): string {
  return `${ownerId}/${docId}/${employeeDocFileName(fileName)}`;
}

export type DocUpload = {
  id: string;
  category: PersonalDocCategory;
  name: string;
  issuer: string | null;
  documentNumber: string | null;
  issuedOn: string | null;
  expiresOn: string | null;
  replacesId: string | null;
  uri: string;
  fileName: string;
  /** True after the database row exists, so a retry only sends the file. */
  rowSaved: boolean;
  attempts: number;
};

export const MAX_DOC_ATTEMPTS = 8;

export function enqueueDoc(items: DocUpload[], item: DocUpload): DocUpload[] {
  if (items.some((x) => x.id === item.id)) return items;
  return [...items, item];
}

export function markDocResult(items: DocUpload[], id: string, ok: boolean, rowSaved?: boolean): DocUpload[] {
  if (ok) return items.filter((x) => x.id !== id);
  return items.map((x) => (x.id === id ? { ...x, attempts: x.attempts + 1, rowSaved: rowSaved ?? x.rowSaved } : x));
}

export function docsReady(items: DocUpload[]): DocUpload[] {
  return items.filter((x) => x.attempts < MAX_DOC_ATTEMPTS);
}

export type DocPoster = (item: DocUpload) => Promise<boolean>;

export async function syncDocs(items: DocUpload[], post: DocPoster): Promise<{ left: DocUpload[]; errors: string[] }> {
  let left = items;
  const errors: string[] = [];
  for (const item of docsReady(items)) {
    try {
      const rowSaved = await post(item);
      left = markDocResult(left, item.id, true, rowSaved);
    } catch (e) {
      errors.push(e instanceof Error ? e.message : String(e));
      const rowSaved = e instanceof DocRowSavedError ? true : item.rowSaved;
      left = markDocResult(left, item.id, false, rowSaved);
    }
  }
  return { left, errors };
}

export class DocRowSavedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DocRowSavedError';
  }
}
