/** Personal documents an employee uploads. Pay files stay in payroll_documents. */

export const PERSONAL_DOC_CATEGORIES = [
  "Certification", "Identification", "Form",
  "Employment Agreement / Contract", "Onboarding", "Personnel Record",
] as const;
export const OFFICE_PERSONNEL_CATEGORIES = [
  "Employment Agreement / Contract", "Onboarding", "Personnel Record",
] as const;
export const RESTRICTED_DOC_CATEGORIES = [
  "Identification", "Employment Agreement / Contract", "Onboarding", "Personnel Record",
] as const;
export type PersonalDocCategory = (typeof PERSONAL_DOC_CATEGORIES)[number];

const SSN = /^[0-9]{3}-?[0-9]{2}-?[0-9]{4}$/;

/** Same rule as public.looks_like_ssn. */
export function looksLikeSsn(value: string): boolean {
  return SSN.test(value.trim());
}

/** Same rule as public.employee_doc_filename. */
export function employeeDocFileName(name: string): string {
  const cleaned = name.trim().replace(/[^A-Za-z0-9._-]/g, "_").replace(/^\.+/, "").slice(0, 120);
  return cleaned || "document";
}

export function employeeDocPath(ownerId: string, docId: string, fileName: string): string {
  return `${ownerId}/${docId}/${employeeDocFileName(fileName)}`;
}

export type EmployeeDoc = {
  id: string;
  owner_id: string;
  category: string;
  name: string;
  issuer: string | null;
  document_number: string | null;
  issued_on: string | null;
  expires_on: string | null;
  storage_path: string;
  file_name: string;
  status: string;
  replaces_id: string | null;
  review_note: string | null;
  created_at: string;
};
