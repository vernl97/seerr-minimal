// Runs unit tests using the `node:test` runner.

import { createWriteStream } from 'node:fs';
import { glob } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { run } from 'node:test';
import * as reporters from 'node:test/reporters';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const resolveImport = (specifier: string) =>
  fileURLToPath(import.meta.resolve(specifier));
const BASE_DIR = join(import.meta.dirname, '../..');

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    // Run tests matching the given pattern
    'test-name-pattern': { type: 'string', short: 'm', multiple: true },
    'test-reporter': { type: 'string', multiple: true },
    // stdout, stderr, or a file path
    'test-reporter-destination': { type: 'string', multiple: true },
    coverage: { type: 'boolean' },
    'experimental-test-coverage': { type: 'boolean' },
    // Passed by the VS Code test runner
    test: { type: 'boolean' },
  },
});

const opts = {
  testNamePattern: values['test-name-pattern'] ?? [],
  testReporter: values['test-reporter'] ?? [],
  testReporterDestination: values['test-reporter-destination'] ?? [],
  experimentalTestCoverage: !!(
    values.coverage || values['experimental-test-coverage']
  ),
};

let files: string[];

if (positionals.length > 0) {
  files = positionals.map((f) => resolve(f));
} else {
  files = [];
  for await (const entry of glob(join(BASE_DIR, 'server/**/*.test.ts'))) {
    files.push(resolve(entry));
  }
  for await (const entry of glob(join(BASE_DIR, 'src/**/*.test.ts'))) {
    files.push(resolve(entry));
  }
  files.sort();
}

// @ts-ignore
process.env.NODE_ENV = 'test';
// configure ts
process.env.TS_NODE_PROJECT = resolveImport('../tsconfig.json');
process.env.TS_NODE_FILES = 'true';

const stream = run({
  files,
  execArgv: [
    '--experimental-test-module-mocks',
    '-r',
    'ts-node/register',
    '-r',
    'tsconfig-paths/register',
    '-r',
    resolveImport('./setup.ts'),
  ],
  coverage: opts.experimentalTestCoverage,
  coverageExcludeGlobs: [
    join(BASE_DIR, 'server/test/**'),
    join(BASE_DIR, 'server/migration/**'),
  ],
  testNamePatterns: opts.testNamePattern,
});

// In CI, write a JUnit report to a file for use by GitHub
if (process.env.CI) {
  const reportStream = createWriteStream(join(BASE_DIR, 'report.xml'));
  stream.compose(reporters.junit).pipe(reportStream);
}

if (opts.testReporter.length > 0) {
  for (let i = 0; i < opts.testReporter.length; i++) {
    const reporterName = opts.testReporter[i];
    // check built-in reporters, otherwise import
    const reporter =
      reporterName in reporters
        ? reporters[reporterName as keyof typeof reporters]
        : await import(reporterName).then((m) => m.default);

    if (reporter == null) {
      console.error('Invalid test reporter: ', reporterName);
      process.exit(1);
    }

    const destArg = opts.testReporterDestination[i];
    const dest =
      destArg === 'stdout' || destArg == null
        ? process.stdout
        : destArg === 'stderr'
          ? process.stderr
          : createWriteStream(destArg);

    stream.compose(reporter).pipe(dest);
  }
} else {
  stream.compose(reporters.spec).pipe(process.stdout);
}
