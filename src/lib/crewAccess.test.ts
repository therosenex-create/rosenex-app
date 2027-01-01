import { test } from "node:test";
import assert from "node:assert/strict";
import { canReviewCrewTime, canSeeSchedules, canCorrectPunches, canReviewJobsitePresence, ATTENDANCE_RESTRICTED, PRESENCE_RESTRICTED, SCHEDULE_RESTRICTED, EMPLOYEE_DOC_VISIBILITY, COMMS_RESTRICTED, SAFETY_RECORDS_RESTRICTED } from "./crewAccess.ts";

test("only the CEO and project managers can review crew punches", () => {
  assert.equal(canReviewCrewTime("admin"), true);
  assert.equal(canReviewCrewTime("project_manager"), true);
  assert.equal(canReviewCrewTime("executive"), false);
  assert.equal(canReviewCrewTime("finance"), false);
  assert.equal(canReviewCrewTime("employee"), false);
});

test("restricted attendance copy does not describe an empty crew", () => {
  assert.match(ATTENDANCE_RESTRICTED, /restricted to the CEO/);
  assert.doesNotMatch(ATTENDANCE_RESTRICTED, /Nobody is checked in|not checked in|0\.00/);
});

test("finance cannot see schedules, and punch correction stays with the CEO", () => {
  assert.equal(canSeeSchedules("finance"), false);
  assert.equal(canSeeSchedules("admin"), true);
  assert.equal(canSeeSchedules("executive"), true);
  assert.equal(canSeeSchedules("project_manager"), true);
  assert.equal(canCorrectPunches("admin"), true);
  assert.equal(canCorrectPunches("executive"), false);
  assert.match(SCHEDULE_RESTRICTED, /restricted/);
  assert.doesNotMatch(SCHEDULE_RESTRICTED, /No published shifts/);
  assert.match(EMPLOYEE_DOC_VISIBILITY, /restricted to the CEO/);
  assert.doesNotMatch(EMPLOYEE_DOC_VISIBILITY, /visible to the CEO, executives, and finance/);
  assert.match(COMMS_RESTRICTED, /restricted to the CEO with two-factor/);
  assert.match(SAFETY_RECORDS_RESTRICTED, /Safety records are restricted to the CEO with two-factor/);
});

test("jobsite GPS review stays with the CEO", () => {
  assert.equal(canReviewJobsitePresence("admin"), true);
  assert.equal(canReviewJobsitePresence("project_manager"), false);
  assert.equal(canReviewJobsitePresence("executive"), false);
  assert.match(PRESENCE_RESTRICTED, /restricted to the CEO with two-factor/);
});
