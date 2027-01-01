import assert from "node:assert/strict";
import test from "node:test";
import { administratorClosed } from "./adminClose";

const punch = { id: "punch-1", user_id: "worker", clock_out: "2026-12-26T18:00:00Z", admin_closed_at: null };

test("a stamped administrator close shows the label", () => {
  assert.equal(administratorClosed({ ...punch, admin_closed_at: "2026-12-28T00:00:00Z" }, []), true);
});

test("an older close shows the label only when the audit row proves another person closed it", () => {
  assert.equal(administratorClosed(punch, [{
    row_id: "punch-1",
    actor_id: "admin",
    action: "update",
    changes: { clock_out: { from: null, to: "2026-12-26T18:00:00Z" } },
  }]), true);
  assert.equal(administratorClosed(punch, [{
    row_id: "punch-1",
    actor_id: "worker",
    action: "update",
    changes: { clock_out: { from: null, to: "2026-12-26T18:00:00Z" } },
  }]), false);
  assert.equal(administratorClosed(punch, []), false);
});

test("an open punch is not labeled closed", () => {
  assert.equal(administratorClosed({ ...punch, clock_out: null, admin_closed_at: "2026-12-28T00:00:00Z" }, []), false);
});
