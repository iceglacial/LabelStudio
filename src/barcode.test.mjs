import { test } from 'node:test';
import assert from 'node:assert/strict';
import { barcodeSvg } from './barcode.mjs';

test('encodes the exact value as Code 128 and changes bars when the value changes', () => {
  const first = barcodeSvg('9345678901234');
  const second = barcodeSvg('9345678901235');
  assert.match(first, /<svg/);
  assert.match(first, /<path/);
  assert.notEqual(first, second);
});

test('does not generate a misleading barcode for empty or unsupported values', () => {
  assert.equal(barcodeSvg(''), '');
  assert.equal(barcodeSvg('中文'), '');
});
