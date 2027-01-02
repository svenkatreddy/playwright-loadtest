#! /usr/bin/env node
'use strict';

const createDebug = require('debug');
const debug = createDebug('playwright-loadtest');
const argv = require('minimist')(process.argv.slice(2));
const fs = require('fs');
const startplaywrightLoadTest = require('.');

const file = argv.file;
const samplesRequested = argv.s || 1;
const concurrencyRequested = argv.c || 1;
// --silent and --silent=true both turn logs off, --silent=false keeps them on.
const silent = argv.silent === true || argv.silent === 'true';
const outputFile = argv.outputFile;
// A bare --timeout or --timeout= is a typo, not 1 or 0.
const parseMs = (value) => {
  if (value === undefined) return 0;
  if (typeof value === 'boolean' || value === '') return NaN;
  return Number(value);
};
const timeout = parseMs(argv.timeout);
const delay = parseMs(argv.delay);

if (!file) {
  console.error('cannot find --file option');
  process.exitCode = 1;
  return;
}

if (!Number.isFinite(timeout) || timeout < 0 || timeout > 2147483647) {
  console.error('--timeout must be a number of milliseconds, 0 or more');
  process.exitCode = 1;
  return;
}

if (!Number.isFinite(delay) || delay < 0 || delay > 2147483647) {
  console.error('--delay must be a number of milliseconds, 0 or more');
  process.exitCode = 1;
  return;
}

if (!silent) {
  createDebug.enable('playwright-loadtest');
}

debug('playwright-loadtest is loading...');

const start = async () => {
  const results = await startplaywrightLoadTest({
    file,
    samplesRequested,
    concurrencyRequested,
    timeout,
    delay,
  });

  if (results) {
    if (outputFile) {
      fs.writeFileSync(outputFile, JSON.stringify(results, null, '\t'));
    }
    if (!silent) {
      console.log(JSON.stringify(results, null, '\t'));
    }
    // Any failed or timed out instance makes the whole run fail, so this
    // can gate a CI job.
    if (results.summary && (results.summary.failed > 0 || results.summary.timedOut > 0)) {
      process.exitCode = 1;
    }
  }
};

start().catch((error) => {
  console.error(error && error.message ? error.message : error);
  process.exitCode = 1;
});
