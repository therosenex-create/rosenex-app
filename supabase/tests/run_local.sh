#!/bin/bash
# Apply every numbered migration to a throwaway local database and run the rolled-back tests.
# Does not touch production.
set -euo pipefail
cd "$(dirname "$0")/../.."
DB="${ROSENEX_TEST_DB:-rosenex_crew_test}"
PSQL=(sudo -u postgres psql -v ON_ERROR_STOP=1)

"${PSQL[@]}" -d postgres -c "select pg_terminate_backend(pid) from pg_stat_activity where datname = '$DB' and pid <> pg_backend_pid();" >/dev/null || true
"${PSQL[@]}" -d postgres -c "drop database if exists \"$DB\";"
"${PSQL[@]}" -d postgres -c "create database \"$DB\";"
echo "bootstrap"
"${PSQL[@]}" -d "$DB" -f supabase/tests/local_bootstrap.sql
for f in supabase/migrations/[0-9]*.sql; do
  echo "apply $f"
  "${PSQL[@]}" -d "$DB" -f "$f"
done

run_one() {
  local f="$1"
  local out code
  set +e
  out=$("${PSQL[@]}" -d "$DB" -f "$f" 2>&1)
  code=$?
  set -e
  if grep -q 'ALLOWED(BAD)' <<<"$out"; then
    printf '%s\n' "$out"
    echo "FAIL $f (a check that must be blocked was allowed)"
    exit 1
  fi
  if grep -q 'FAILED:' <<<"$out"; then
    printf '%s\n' "$out"
    echo "FAIL $f"
    exit 1
  fi
  if grep -q 'ALL CREW TESTS PASSED\|ALL CREW FIELD TESTS PASSED\|ALL CREW DOCUMENT TESTS PASSED\|ALL BUSINESS MODULE TESTS PASSED' <<<"$out"; then
    echo "PASS $f"
    return
  fi
  if grep -q 'TEST RESULTS:' <<<"$out"; then
    echo "PASS $f"
    printf '%s\n' "$out" | sed -n 's/.*TEST RESULTS: //p'
    return
  fi
  printf '%s\n' "$out"
  echo "FAIL $f (exit $code, no expected result)"
  exit 1
}

run_one supabase/tests/phase2_access_test.sql
run_one supabase/tests/phase3_approvals_test.sql
run_one supabase/tests/phase4_finance_test.sql
run_one supabase/tests/phase5_compliance_messaging_test.sql
run_one supabase/tests/0007_crew_foundation_test.sql
run_one supabase/tests/0008_crew_field_test.sql
run_one supabase/tests/0010_employee_documents_test.sql
run_one supabase/tests/0012_business_modules_test.sql
echo "all migration tests passed"
