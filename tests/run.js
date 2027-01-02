import { spawnSync } from 'node:child_process';
import { globSync } from 'node:fs';
import { normalize } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { run } from 'node:test';
import { spec } from 'node:test/reporters';

// The CLI sorts paths, leaving Chromium and the crash subprocess near the end.
// Give these files a head start; Node still owns parallelism and process isolation.
const first = ['tests/recovery.test.js', 'source/backend/access.test.js', 'source/backend/startup.test.js'];
const patterns = ['source/adapter/*.test.js', 'source/backend/*.test.js', 'tests/*.test.js'];
if (process.argv.length > 2) {
  // Let Node parse explicit options such as --test-concurrency or --test-reporter.
  const args = [...process.execArgv, '--test', ...process.argv.slice(2), ...patterns];
  const { status, error } = spawnSync(process.execPath, args, { stdio: 'inherit' });
  if (error) throw error;
  process.exitCode = status ?? 1;
} else {
  const files = [...new Set([...first, ...globSync(patterns).sort()].map(normalize))];
  const suite = run({ files, concurrency: true });
  suite.on('test:fail', () => { process.exitCode = 1; });
  await pipeline(suite, new spec(), process.stdout);
}
