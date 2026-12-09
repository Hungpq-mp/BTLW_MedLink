import assert from 'node:assert/strict';
import test from 'node:test';

import {
  isProvided,
  isUuid,
  normalizeNullableText,
} from '../src/server/p1Validation.ts';

test('UUID validation accepts a valid UUID and rejects invalid values', () => {
  assert.equal(isUuid('20000000-0000-4000-8000-000000000101'), true);
  assert.equal(isUuid('not-a-uuid'), false);
  assert.equal(isUuid(null), false);
});

test('provided-field detection distinguishes omitted, null, and empty values', () => {
  const body: Record<string, unknown> = { departmentId: null };
  assert.equal(isProvided(body, 'departmentId'), true);
  assert.equal(isProvided(body, 'position'), false);
  assert.equal(body.departmentId, null);

  assert.equal(normalizeNullableText(null, 'position', 120), null);
  assert.equal(normalizeNullableText('  Bac si  ', 'position', 120), 'Bac si');
  assert.throws(() => normalizeNullableText('', 'position', 120), /không được để trống/);
});
