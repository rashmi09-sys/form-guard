import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { protect, scan } from '../src/index.ts';

const suite = JSON.parse(fs.readFileSync(new URL('../../../reference-tests/form-guard/tests.json', import.meta.url), 'utf8')).formGuardMatcher;

for (const c of suite.tests) {
  test(`reference: ${c.name}`, () => {
    const e = protect('f1', c.field.value, c.field.kind);
    assert.ok(e, 'value should be protectable');
    const m = scan({ url: c.request.url, body: c.request.body }, [e!]);
    assert.equal(m.length > 0, c.expectMatch, `expected match=${c.expectMatch}, got ${JSON.stringify(m)}`);
  });
}
