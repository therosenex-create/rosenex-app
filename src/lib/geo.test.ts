import { test } from "node:test";
import assert from "node:assert/strict";
import {
  appendAttendanceEvent, approvedGeofence, classifyPunchLocation, duplicateAttendanceEvent,
  haversineMeters, reviewReason, shiftLocationDiscrepancy, type AttendanceEvent, type Geofence,
} from "./geo.ts";

/** Synthetic test fence. These are not a Rosenex jobsite and are not stored as an approved boundary. */
const TEST_FENCE: Geofence = { lat: 32.7, lng: -117.1, radiusM: 200, label: "STAGING TEST synthetic fence" };

test("a punch inside the approved radius is verified", () => {
  const verdict = classifyPunchLocation({
    lat: 32.7004, lng: -117.1002, accuracyM: 12, gpsStatus: "captured", geofence: TEST_FENCE, event: "check_in",
  });
  assert.equal(verdict.verified, true);
  assert.equal(verdict.needsReview, false);
  assert.equal(verdict.exception, null);
  assert.ok((verdict.distanceM ?? 999) < TEST_FENCE.radiusM);
});

test("a punch outside the approved radius is flagged and not verified", () => {
  const far = classifyPunchLocation({
    lat: 32.72, lng: -117.1, accuracyM: 10, gpsStatus: "captured", geofence: TEST_FENCE, event: "check_in",
  });
  assert.equal(far.verified, false);
  assert.equal(far.exception, "check_in_outside");
  const out = classifyPunchLocation({
    lat: 32.72, lng: -117.1, accuracyM: 10, gpsStatus: "captured", geofence: TEST_FENCE, event: "check_out",
  });
  assert.equal(out.exception, "check_out_outside");
});

test("a missing geofence is flagged for review and never marked verified", () => {
  assert.equal(approvedGeofence({ geofence_lat: null, geofence_lng: null, geofence_radius_m: null }), null);
  const verdict = classifyPunchLocation({
    lat: 32.7, lng: -117.1, accuracyM: 8, gpsStatus: "captured", geofence: null, event: "check_in",
  });
  assert.equal(verdict.verified, false);
  assert.equal(verdict.exception, "geofence_not_set");
  assert.match(verdict.label, /Geofence not set/);
});

test("unavailable GPS, denied permission, and a failed location are flagged", () => {
  assert.equal(classifyPunchLocation({
    lat: null, lng: null, accuracyM: null, gpsStatus: "unavailable", geofence: TEST_FENCE, event: "check_in",
  }).exception, "gps_unavailable");
  assert.equal(classifyPunchLocation({
    lat: null, lng: null, accuracyM: null, gpsStatus: "permission_denied", geofence: TEST_FENCE, event: "check_out",
  }).exception, "permission_denied");
  assert.equal(classifyPunchLocation({
    lat: null, lng: null, accuracyM: null, gpsStatus: "failed", geofence: TEST_FENCE, event: "check_in",
  }).exception, "offline_location_failed");
});

test("missing or poor accuracy is unreliable and never verified", () => {
  const missing = classifyPunchLocation({
    lat: 32.7, lng: -117.1, accuracyM: null, gpsStatus: "captured", geofence: TEST_FENCE, event: "check_in",
  });
  assert.equal(missing.verified, false);
  assert.equal(missing.needsReview, true);
  assert.equal(missing.exception, "location_discrepancy");
  const poor = classifyPunchLocation({
    lat: 32.7, lng: -117.1, accuracyM: 400, gpsStatus: "captured", geofence: TEST_FENCE, event: "check_in",
  });
  assert.equal(poor.verified, false);
  assert.equal(poor.exception, "location_discrepancy");
  const widerThanFence = classifyPunchLocation({
    lat: 32.7, lng: -117.1, accuracyM: 180, gpsStatus: "captured", geofence: { ...TEST_FENCE, radiusM: 100 }, event: "check_out",
  });
  assert.equal(widerThanFence.verified, false);
});

test("a reading that may fall outside the boundary is not verified", () => {
  const fence: Geofence = { lat: 32.7, lng: -117.1, radiusM: 100, label: "STAGING TEST synthetic fence" };
  const uncertain = classifyPunchLocation({
    lat: 32.70085, lng: -117.1, accuracyM: 40, gpsStatus: "captured", geofence: fence, event: "check_in",
  });
  assert.ok((uncertain.distanceM ?? 0) > 90 && (uncertain.distanceM ?? 0) < 100);
  assert.equal(uncertain.verified, false);
  assert.equal(uncertain.needsReview, true);
  assert.equal(uncertain.exception, "location_discrepancy");
  const inside = classifyPunchLocation({
    lat: 32.7002, lng: -117.1, accuracyM: 20, gpsStatus: "captured", geofence: fence, event: "check_in",
  });
  assert.equal(inside.verified, true);
});

test("coordinates without accuracy are shown as accuracy not recorded", () => {
  assert.equal(reviewReason({
    lat: 32.955, lng: -117.036, accuracy_m: null, exception_code: "geofence_not_set", detail: "Geofence not set",
  }), "Accuracy not recorded");
  assert.equal(reviewReason({
    lat: null, lng: null, accuracy_m: null, exception_code: "gps_unavailable", detail: "GPS unavailable",
  }), "GPS unavailable");
  const gap = shiftLocationDiscrepancy({ lat: 32.7, lng: -117.1 }, { lat: 32.9, lng: -117.1 });
  assert.ok(gap);
  assert.equal(gap?.exception, "location_discrepancy");
  assert.equal(shiftLocationDiscrepancy({ lat: 32.7, lng: -117.1 }, { lat: 32.7002, lng: -117.1001 }), null);
});

test("duplicate check-in or check-out events are detected", () => {
  const first: AttendanceEvent = {
    id: "e1", entryId: "punch-1", kind: "check_in", lat: 32.7, lng: -117.1, recordedAt: "2026-12-28T00:00:00.000Z",
  };
  assert.equal(duplicateAttendanceEvent([first], "punch-1", "check_in"), true);
  assert.equal(duplicateAttendanceEvent([first], "punch-1", "check_out"), false);
});

test("a correction appends an event and leaves the original GPS record unchanged", () => {
  const original: AttendanceEvent = {
    id: "e1", entryId: "punch-1", kind: "check_in", lat: 32.7001, lng: -117.1001, recordedAt: "2026-12-28T00:00:00.000Z",
  };
  const log = [original];
  const next = appendAttendanceEvent(log, {
    id: "e2", entryId: "punch-1", kind: "correction_void", lat: 32.7001, lng: -117.1001, recordedAt: "2026-12-28T01:00:00.000Z",
  });
  assert.equal(log.length, 1);
  assert.equal(log[0], original);
  assert.equal(original.lat, 32.7001);
  assert.equal(next.length, 2);
  assert.equal(next[0].lat, 32.7001);
  assert.equal(next[1].kind, "correction_void");
});

test("haversine distance is about 111 km per degree of latitude", () => {
  const meters = haversineMeters(32, -117, 33, -117);
  assert.ok(meters > 110_000 && meters < 112_500);
});
