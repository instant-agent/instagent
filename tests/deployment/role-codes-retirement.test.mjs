import test from 'node:test';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

test('role-code retirement with offline relay replies', () => {
  const suite = fileURLToPath(new URL('./role_codes_retirement.py', import.meta.url));
  execFileSync('python3', ['-B', suite], { stdio: 'inherit' });
});
