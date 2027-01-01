export const LOCATION_DISCLOSURE =
  'Location is captured only when you check in or check out, to confirm jobsite presence. Rosenex does not track your location in the background or while you are off duty.';

export function accuracyText(accuracyM: number | null | undefined): string {
  if (accuracyM == null || !Number.isFinite(Number(accuracyM))) return 'Accuracy not recorded';
  return `Accuracy ${Math.round(Number(accuracyM))} m`;
}
