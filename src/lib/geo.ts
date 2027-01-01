/** Jobsite geofence checks. Coordinates are never invented here. */

export type GpsStatus = "captured" | "permission_denied" | "unavailable" | "failed";

export type Geofence = {
  lat: number;
  lng: number;
  radiusM: number;
  label?: string | null;
};

export type LocationVerdict = {
  verified: boolean;
  needsReview: boolean;
  exception: string | null;
  distanceM: number | null;
  label: string;
};

const EARTH_M = 6_371_000;
/** GPS worse than this is unreliable and needs administrator review. */
export const ACCURACY_REVIEW_M = 150;

export function accuracyLabel(accuracyM: number | null | undefined) {
  if (accuracyM == null || !Number.isFinite(Number(accuracyM))) return "Accuracy not recorded";
  return `Accuracy ${Math.round(Number(accuracyM))} m`;
}

export function accuracyUnreliable(accuracyM: number | null | undefined, radiusM?: number | null) {
  if (accuracyM == null || !Number.isFinite(Number(accuracyM)) || Number(accuracyM) <= 0) return true;
  if (Number(accuracyM) > ACCURACY_REVIEW_M) return true;
  if (radiusM != null && Number.isFinite(radiusM) && radiusM > 0 && Number(accuracyM) > radiusM) return true;
  return false;
}
/** Check-in and check-out farther apart than this need review when no tighter rule applies. */
export const SHIFT_SPAN_REVIEW_M = 5_000;

export function isFiniteCoord(lat: number | null | undefined, lng: number | null | undefined) {
  return lat != null && lng != null && Number.isFinite(lat) && Number.isFinite(lng)
    && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180;
}

export function approvedGeofence(row: {
  geofence_lat?: number | null;
  geofence_lng?: number | null;
  geofence_radius_m?: number | null;
  geofence_label?: string | null;
} | null | undefined): Geofence | null {
  if (!row) return null;
  const lat = row.geofence_lat ?? null;
  const lng = row.geofence_lng ?? null;
  const radiusM = row.geofence_radius_m ?? null;
  if (!isFiniteCoord(lat, lng) || radiusM == null || !Number.isFinite(radiusM) || radiusM <= 0) return null;
  return { lat: lat as number, lng: lng as number, radiusM, label: row.geofence_label ?? null };
}

export function haversineMeters(lat1: number, lng1: number, lat2: number, lng2: number) {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2
    + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_M * Math.asin(Math.min(1, Math.sqrt(a)));
}

export function classifyPunchLocation(input: {
  lat: number | null;
  lng: number | null;
  accuracyM: number | null;
  gpsStatus: GpsStatus | null;
  geofence: Geofence | null;
  event: "check_in" | "check_out";
}): LocationVerdict {
  const status = input.gpsStatus ?? (isFiniteCoord(input.lat, input.lng) ? "captured" : "unavailable");
  if (status === "permission_denied") {
    return { verified: false, needsReview: true, exception: "permission_denied", distanceM: null, label: "Location permission disabled" };
  }
  if (status === "failed") {
    return { verified: false, needsReview: true, exception: "offline_location_failed", distanceM: null, label: "Location failed or the phone was offline" };
  }
  if (status !== "captured" || !isFiniteCoord(input.lat, input.lng)) {
    return { verified: false, needsReview: true, exception: "gps_unavailable", distanceM: null, label: "GPS unavailable" };
  }
  if (accuracyUnreliable(input.accuracyM, input.geofence?.radiusM)) {
    return {
      verified: false, needsReview: true, exception: "location_discrepancy", distanceM: null,
      label: input.accuracyM == null || !Number.isFinite(input.accuracyM)
        ? "Accuracy not recorded. Administrator review required"
        : "Location accuracy is unreliable and needs administrator review",
    };
  }
  if (!input.geofence) {
    return { verified: false, needsReview: true, exception: "geofence_not_set", distanceM: null, label: "Geofence not set" };
  }
  const distanceM = haversineMeters(input.lat as number, input.lng as number, input.geofence.lat, input.geofence.lng);
  const accuracyM = Number(input.accuracyM);
  if (distanceM > input.geofence.radiusM) {
    return {
      verified: false, needsReview: true,
      exception: input.event === "check_out" ? "check_out_outside" : "check_in_outside",
      distanceM,
      label: input.event === "check_out" ? "Check-out outside the jobsite" : "Check-in outside the jobsite",
    };
  }
  if (distanceM + accuracyM > input.geofence.radiusM) {
    return {
      verified: false, needsReview: true, exception: "location_discrepancy", distanceM,
      label: "The accuracy radius may fall outside the jobsite. Administrator review required",
    };
  }
  return { verified: true, needsReview: false, exception: null, distanceM, label: "Inside the approved jobsite boundary" };
}

/** Stored labels stay on the record. The review screen names a missing accuracy honestly. */
export function reviewReason(event: {
  lat: number | null;
  lng: number | null;
  accuracy_m?: number | null;
  exception_code?: string | null;
  detail?: string | null;
}) {
  if (isFiniteCoord(event.lat, event.lng) && (event.accuracy_m == null || !Number.isFinite(Number(event.accuracy_m)))) {
    return "Accuracy not recorded";
  }
  return event.detail || exceptionLabel(event.exception_code);
}

export function shiftLocationDiscrepancy(
  inn: { lat: number | null; lng: number | null },
  out: { lat: number | null; lng: number | null },
) {
  if (!isFiniteCoord(inn.lat, inn.lng) || !isFiniteCoord(out.lat, out.lng)) return null;
  const distanceM = haversineMeters(inn.lat as number, inn.lng as number, out.lat as number, out.lng as number);
  if (distanceM <= SHIFT_SPAN_REVIEW_M) return null;
  return { distanceM, exception: "location_discrepancy" as const, label: "Check-in and check-out locations need supervisor review" };
}

export type AttendanceEvent = {
  id: string;
  entryId: string;
  kind: string;
  lat: number | null;
  lng: number | null;
  recordedAt: string;
};

/** Corrections append a new event. Earlier attendance and GPS rows stay unchanged. */
export function appendAttendanceEvent(log: readonly AttendanceEvent[], event: AttendanceEvent): AttendanceEvent[] {
  return [...log, event];
}

export function duplicateAttendanceEvent(log: readonly AttendanceEvent[], entryId: string, kind: string) {
  return log.some((e) => e.entryId === entryId && e.kind === kind);
}

export function exceptionLabel(code: string | null | undefined) {
  switch (code) {
    case "check_in_outside": return "Check-in outside the jobsite";
    case "check_out_outside": return "Check-out outside the jobsite";
    case "gps_unavailable": return "GPS unavailable";
    case "permission_denied": return "Location permission disabled";
    case "offline_location_failed": return "Location failed or the phone was offline";
    case "geofence_not_set": return "Geofence not set";
    case "duplicate_event": return "Duplicate attendance event";
    case "location_discrepancy": return "Location discrepancy needs supervisor review";
    default: return code ? code : "No exception";
  }
}

export const LOCATION_DISCLOSURE =
  "Location is captured only when you check in or check out, to confirm jobsite presence. Rosenex does not track your location in the background or while you are off duty.";
