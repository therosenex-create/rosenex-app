/** Dates for keeping a QuickBooks PDF. The app does not read wages out of the file. */

export const W2_PAY_TYPES = ["Pay stub", "W-2", "W-2c", "W-4"] as const;
export const CONTRACTOR_PAY_TYPES = ["1099-NEC", "W-9"] as const;

export function payDocTypes(workerClass: string): readonly string[] {
  return workerClass === "contractor" ? CONTRACTOR_PAY_TYPES : W2_PAY_TYPES;
}

/** Pay stubs: four years after the pay date. Tax forms: January 31 four years after the filing deadline. */
export function retainUntil(docType: string, payDate: string | null, taxYear: number | null): string {
  if (docType === "Pay stub") {
    if (!payDate) throw new Error("A pay statement needs a pay date.");
    const [y, m, d] = payDate.split("-").map(Number);
    return new Date(Date.UTC(y + 4, m - 1, d)).toISOString().slice(0, 10);
  }
  if (!taxYear) throw new Error("A tax document needs a tax year.");
  return `${taxYear + 5}-01-31`;
}

export async function sha256Hex(buf: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", buf);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
