// Which published files belong on this person's phone. The database enforces
// the same split. QuickBooks remains the payroll record; nothing here is an amount.

export type WorkerClass = 'w2' | 'contractor';

export type PayDoc = {
  id: string;
  doc_type: string;
  pay_date: string | null;
  pay_period_start: string | null;
  pay_period_end: string | null;
  tax_year: number | null;
  storage_path: string;
};

const W2_TYPES = ['Pay stub', 'W-2', 'W-2c', 'W-4'];
const CONTRACTOR_TYPES = ['1099-NEC', 'W-9'];

export function allowedDocTypes(workerClass: WorkerClass): string[] {
  return workerClass === 'contractor' ? CONTRACTOR_TYPES : W2_TYPES;
}

export function visibleDocs(docs: PayDoc[], workerClass: WorkerClass): PayDoc[] {
  const allowed = new Set(allowedDocTypes(workerClass));
  return docs.filter((d) => allowed.has(d.doc_type));
}

export type DocGroup = 'payments' | 'tax';

export function docGroup(docType: string): DocGroup {
  return docType === 'Pay stub' ? 'payments' : 'tax';
}

/** Consent row the person must have granted before the file opens. */
export function consentFor(docType: string): 'Electronic pay statements' | 'Electronic W-2' | 'Electronic 1099' {
  if (docType === 'Pay stub') return 'Electronic pay statements';
  if (docType === '1099-NEC' || docType === 'W-9') return 'Electronic 1099';
  return 'Electronic W-2';
}

export const CONSENT_TEXT: Record<string, { version: string; body: string }> = {
  'Electronic pay statements': {
    version: 'pay-2026-1',
    body: 'Rosenex can deliver your pay statements in this app instead of on paper. QuickBooks Online Payroll is the payroll record. This app does not calculate your pay. You can withdraw this consent or ask for a paper copy at any time. You need a phone or computer that can open a PDF.',
  },
  'Electronic W-2': {
    version: 'w2-2026-1',
    body: 'Rosenex can deliver your Form W-2, and show the W-4 on file, in this app instead of only on paper. You can withdraw this consent or ask for a paper copy at any time. If your address or email changes, tell the office. You need a phone or computer that can open a PDF through January 31 of the year after the form is issued.',
  },
  'Electronic 1099': {
    version: '1099-2026-1',
    body: 'Rosenex can deliver your Form 1099-NEC and the W-9 on file in this app instead of only on paper. You can withdraw this consent or ask for a paper copy at any time. You need a phone or computer that can open a PDF.',
  },
};
