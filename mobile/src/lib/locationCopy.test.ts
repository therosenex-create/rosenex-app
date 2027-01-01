import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { accuracyText, LOCATION_DISCLOSURE } from './locationCopy.ts';

test('location copy says check-in and check-out only', () => {
  assert.match(LOCATION_DISCLOSURE, /only when you check in or check out/);
  assert.match(LOCATION_DISCLOSURE, /does not track your location in the background/);
});

test('accuracy is shown in meters or marked not recorded', () => {
  assert.equal(accuracyText(12.4), 'Accuracy 12 m');
  assert.equal(accuracyText(null), 'Accuracy not recorded');
});

test('mobile config and example do not name the production project', () => {
  const config = readFileSync(new URL('./config.ts', import.meta.url), 'utf8');
  const example = readFileSync(new URL('../../.env.example', import.meta.url), 'utf8');
  const app = readFileSync(new URL('../../app.json', import.meta.url), 'utf8');
  for (const text of [config, example, app]) {
    assert.doesNotMatch(text, /https:\/\/[a-z0-9]+\.supabase\.co/);
  }
  assert.match(example, /YOUR-STAGING-PROJECT/);
  assert.match(app, /ITSAppUsesNonExemptEncryption/);
  assert.match(app, /locationAlwaysAndWhenInUsePermission": false/);
});
