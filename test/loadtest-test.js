'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFile } = require('node:child_process');

// index-test.js mocks child_process and loads bin.js before this file runs.
// Drop that mock and the cached copy of index.js so these tests run real
// child processes against small scripts written to a temp folder.
const mock = require('mock-require');
mock.stopAll();
delete require.cache[require.resolve('../index')];
const startLoadTest = require('../index');

const binPath = path.join(__dirname, '..', 'bin.js');
let tempDir;

const writeScript = (name, code) => {
  const file = path.join(tempDir, name);
  fs.writeFileSync(file, code);
  return file;
};

const runBin = (args) => new Promise((resolve) => {
  execFile(process.execPath, [binPath, ...args], (error, stdout, stderr) => {
    resolve({ code: error ? error.code : 0, stdout, stderr });
  });
});

describe('loadtest options', function () {
  this.timeout(15000);

  before(() => {
    // A space in the path proves the script runs without a shell splitting it.
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'playwright loadtest test-'));
  });

  after(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('reports a successful instance with exit code 0', async () => {
    const file = writeScript('ok.js', "console.log('hello from instance');\n");
    const results = await startLoadTest({ file, samplesRequested: 1, concurrencyRequested: 2 });
    const first = results.sample1.concurrency['1'];
    assert.equal(first.status, 'success');
    assert.equal(first.exitCode, 0);
    assert.match(first.stdout, /hello from instance/);
    assert.deepEqual(results.summary, { total: 2, succeeded: 2, failed: 0, timedOut: 0 });
  });

  it('reports a failing instance with its error and exit code, and keeps going', async () => {
    const file = writeScript('fail.js', "console.error('boom');\nprocess.exit(3);\n");
    const results = await startLoadTest({ file, samplesRequested: 2, concurrencyRequested: 1 });
    const first = results.sample1.concurrency['1'];
    assert.equal(first.status, 'failed');
    assert.equal(first.exitCode, 3);
    assert.match(first.stderr, /boom/);
    assert.ok(first.error);
    // The second sample still ran after the first one failed.
    assert.equal(results.sample2.concurrency['1'].status, 'failed');
    assert.deepEqual(results.summary, { total: 2, succeeded: 0, failed: 2, timedOut: 0 });
  });

  it('caps captured output and marks it truncated', async () => {
    const file = writeScript('chatty.js',
      "console.log('x'.repeat(5000));\nconsole.error('y'.repeat(5000));\n");
    const results = await startLoadTest({ file, samplesRequested: 1, concurrencyRequested: 1 });
    const entry = results.sample1.concurrency['1'];
    assert.equal(entry.status, 'success');
    assert.ok(entry.stdout.endsWith('... (truncated)'));
    assert.ok(entry.stderr.endsWith('... (truncated)'));
  });

  it('rejects timer values above the setTimeout maximum', () => {
    const file = writeScript('ok2.js', '');
    assert.throws(
      () => startLoadTest({ file, timeout: 2147483648 }),
      /timeout must be a number/
    );
  });

  it('does not fail an instance just for writing to stderr', async () => {
    const file = writeScript('warn.js', "console.error('just a warning');\n");
    const results = await startLoadTest({ file, samplesRequested: 1, concurrencyRequested: 1 });
    assert.equal(results.sample1.concurrency['1'].status, 'success');
    assert.match(results.sample1.concurrency['1'].stderr, /just a warning/);
  });

  it('kills an instance that runs past the timeout', async () => {
    const file = writeScript('slow.js', 'setTimeout(() => {}, 10000);\n');
    const started = Date.now();
    const results = await startLoadTest({
      file,
      samplesRequested: 1,
      concurrencyRequested: 1,
      timeout: 300,
    });
    const elapsed = Date.now() - started;
    const entry = results.sample1.concurrency['1'];
    assert.equal(entry.status, 'timeout');
    assert.equal(entry.exitCode, null);
    assert.match(entry.error, /timed out after 300ms/);
    assert.ok(elapsed < 5000, `timeout should cut the run short, took ${elapsed}ms`);
    assert.deepEqual(results.summary, { total: 1, succeeded: 0, failed: 0, timedOut: 1 });
  });

  it('staggers instance starts by the delay', async () => {
    const file = writeScript('quick.js', "console.log('quick');\n");
    const started = Date.now();
    const results = await startLoadTest({
      file,
      samplesRequested: 1,
      concurrencyRequested: 3,
      delay: 250,
    });
    const elapsed = Date.now() - started;
    assert.equal(results.summary.succeeded, 3);
    // Instance 3 starts after two delays, so the sample cannot finish
    // much before 500ms even though each script is instant.
    assert.ok(elapsed >= 450, `expected staggered starts, finished in ${elapsed}ms`);
  });

  it('logs each instance start and end through onInstanceLog', async () => {
    const file = writeScript('logged.js', "console.log('logged');\n");
    const events = [];
    await startLoadTest({
      file,
      samplesRequested: 1,
      concurrencyRequested: 2,
      onInstanceLog: (event) => events.push(event),
    });
    assert.equal(events.filter((e) => e.event === 'start').length, 2);
    const ends = events.filter((e) => e.event === 'end');
    assert.equal(ends.length, 2);
    ends.forEach((e) => {
      assert.equal(e.status, 'success');
      assert.equal(e.exitCode, 0);
      assert.equal(typeof e.durationMs, 'number');
    });
  });

  it('rejects a negative timeout or delay', () => {
    assert.throws(() => startLoadTest({ file: 'x.js', timeout: -1 }), TypeError);
    assert.throws(() => startLoadTest({ file: 'x.js', delay: 'soon' }), TypeError);
  });

  it('bin exits 0 when every instance passes', async () => {
    const file = writeScript('bin-ok.js', "console.log('ok');\n");
    const run = await runBin([`--file=${file}`, '--s=1', '--c=1']);
    assert.equal(run.code, 0);
    const results = JSON.parse(run.stdout.slice(run.stdout.indexOf('{')));
    assert.equal(results.summary.succeeded, 1);
  });

  it('bin exits 1 when an instance fails', async () => {
    const file = writeScript('bin-fail.js', 'process.exit(2);\n');
    const run = await runBin([`--file=${file}`, '--s=1', '--c=1']);
    assert.equal(run.code, 1);
    const results = JSON.parse(run.stdout.slice(run.stdout.indexOf('{')));
    assert.equal(results.summary.failed, 1);
    assert.equal(results.sample1.concurrency['1'].exitCode, 2);
  });

  it('bin exits 1 on timeout and on a missing --file', async () => {
    const file = writeScript('bin-slow.js', 'setTimeout(() => {}, 10000);\n');
    const timedOutRun = await runBin([`--file=${file}`, '--timeout=300']);
    assert.equal(timedOutRun.code, 1);
    const results = JSON.parse(timedOutRun.stdout.slice(timedOutRun.stdout.indexOf('{')));
    assert.equal(results.summary.timedOut, 1);

    const noFileRun = await runBin([]);
    assert.equal(noFileRun.code, 1);
    assert.match(noFileRun.stderr, /cannot find --file option/);
  });
});
