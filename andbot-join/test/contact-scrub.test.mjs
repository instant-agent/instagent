import assert from 'node:assert/strict';
import test from 'node:test';
import { scrubContacts } from '../contact-scrub.js';

for (const text of [
  '2018 - 2022',
  'Dec 2022 - Jun 2026',
  '2021-2023',
  '2026-01-15',
  'date: "2025-11-03"',
  'ISBN: 978-7-5166-1234-5',
  'ORCID: https://orcid.example.invalid/0000-0002-1825-0097',
  'Θ(C7) >= 3.32481 1234',
  'Θ(C7) >= 3.13800138000',
  'Physics Review Letters, 120, 123456 (2018)',
  'https://figma.example.invalid/community/file/1234567890123456789',
  'https://user-images.example.invalid/24626438/123456789-a78ae00',
  'Address: 1234 Example Avenue, Building 5678, Sample City 10001-1234',
  'ID: 113800138000 138001380001 A13800138000 13800138000Z 字13800138000 13800138000字',
  'Paths: /13800138000 13800138000/ /202-555-0148',
]) {
  test(`keeps ${text}`, () => assert.equal(scrubContacts(text), text));
}

for (const [label, number] of [
  ['Tel: ', '(021) 6543 2100'],
  ['pHoNe ', '+41 21 693 1234'],
  ['FAX. ', '021-6543-2100'],
  ['Mobile：', '138 0013 8000'],
  ['Cell ', '13800138000'],
  ['Ph.: ', '6543 2100'],
  ['T ', '65432100'],
  ['P: ', '6543-2100'],
  ['电话：', '010-6275 1234'],
  ['手机 ', '138 0013 8000'],
  ['座机: ', '(010)6275-1234'],
  ['办公联系电话 ： ', '010 6275 1234'],
  ['', '+1 (202) 555-0148'],
  ['', '+86 138 0013 8000'],
  ['', '+12345678'],
  ['', '(202) 555-0148'],
  ['', '202-555-0148'],
  ['', '13800138000'],
]) {
  test(`scrubs ${label}${number}`, () => {
    assert.equal(scrubContacts(`${label}${number}.`), `${label}[phone].`);
  });
}

test('keeps numbers of phone-like shapes inside URLs', () => {
  const url = 'HTTPS://example.invalid/13800138000/202-555-0148?number=+12345678';
  assert.equal(scrubContacts(`Phone: ${url}\tPhone: 202-555-0148`), `Phone: ${url}\tPhone: [phone]`);
});

test('still scrubs plain and obfuscated email addresses, including email in a URL', () => {
  const text = 'contact@example.invalid, contact [at] example [dot] invalid, contact (at) example (dot) invalid, https://example.invalid/contact@example.invalid';
  assert.equal(scrubContacts(text), '[email], [email], [email], https://example.invalid/[email]');
});

test('keeps education dates and address details alongside phone numbers', () => {
  const education = 'Example University, BSc (2018 - 2022)\nSample University, MSc (Dec 2022 - Jun 2026)';
  const address = '1234 Example Avenue, Building 5678, Sample City 10001-1234';
  assert.equal(
    scrubContacts(`${education}\n${address}\nTel: (021) 6543 2100\n+86 138 0013 8000`),
    `${education}\n${address}\nTel: [phone]\n[phone]`,
  );
});
