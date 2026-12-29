'use strict';

const createDebug = require('debug');
const debug = createDebug('playwright-loadtest');
const execFile = require('child_process').execFile;
const perf = require('execution-time')();

const defaultOptions = {
  file: '',
  samplesRequested: 1,
  concurrencyRequested: 1,
  // Milliseconds an instance may run before it is killed. 0 means no limit.
  timeout: 0,
  // Milliseconds to wait between starting concurrent instances in a sample,
  // so instance 2 starts one delay after instance 1, instance 3 after two, and so on.
  delay: 0,
  results: null,
  samplesCount: 0,
  // Optional function called when an instance starts and when it finishes.
  onInstanceLog: null,
};

debug('playwright-loadtest is loading...');

// Keep captured output in the results useful without letting one chatty
// script make the whole results file huge.
const MAX_CAPTURED_OUTPUT = 2000;

const capOutput = (text) => {
  if (!text) return '';
  const trimmed = String(text).trim();
  if (trimmed.length <= MAX_CAPTURED_OUTPUT) return trimmed;
  return `${trimmed.slice(0, MAX_CAPTURED_OUTPUT)}... (truncated)`;
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const checkNonNegativeNumber = (name, value) => {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    throw new TypeError(`${name} must be a number of milliseconds, 0 or more`);
  }
};

const startSampleLogPerformance = (results, samplesCount) => {
  perf.start(`sampleCall${samplesCount + 1}`);
  results[`sample${samplesCount + 1}`] = { concurrency: {} };
};

const stopSampleLogPerformance = (results, samplesCount) => {
  results[`sample${samplesCount + 1}`].sample = perf.stop(`sampleCall${samplesCount + 1}`);
};

const executeTheCommand = async function ({
  file,
  concurrencyCount,
  samplesCount,
  results,
  timeout,
  delay,
  onInstanceLog,
}) {
  const sampleNumber = samplesCount + 1;
  const instanceNumber = concurrencyCount + 1;

  if (delay > 0 && concurrencyCount > 0) {
    await sleep(delay * concurrencyCount);
  }

  const perfName = `sample${sampleNumber}concurrencyCount${instanceNumber}`;
  perf.start(perfName);
  debug(`start - sample: ${sampleNumber}, instance: ${instanceNumber}`);
  if (onInstanceLog) {
    onInstanceLog({ event: 'start', sample: sampleNumber, instance: instanceNumber });
  }

  const outcome = await new Promise((resolve) => {
    let timedOut = false;
    let killTimer = null;
    let forceKillTimer = null;

    // Run the script directly, without a shell, so a timeout kill reaches
    // the script itself.
    const child = execFile(process.execPath, [file], function (error, stdout, stderr) {
      if (killTimer) clearTimeout(killTimer);
      if (forceKillTimer) clearTimeout(forceKillTimer);
      resolve({ error, stdout, stderr, timedOut });
    });

    if (timeout > 0) {
      killTimer = setTimeout(() => {
        timedOut = true;
        child.kill('SIGTERM');
        // Give the script a moment to shut down, then force it.
        forceKillTimer = setTimeout(() => child.kill('SIGKILL'), 2000);
        if (forceKillTimer.unref) forceKillTimer.unref();
      }, timeout);
    }
  });

  const entry = perf.stop(perfName);
  const { error, stdout, stderr, timedOut } = outcome;

  if (timedOut) {
    entry.status = 'timeout';
    entry.exitCode = null;
    entry.error = `timed out after ${timeout}ms`;
  } else if (error) {
    entry.status = 'failed';
    entry.exitCode = typeof error.code === 'number' ? error.code : null;
    if (error.signal) entry.signal = error.signal;
    entry.error = error.message;
  } else {
    entry.status = 'success';
    entry.exitCode = 0;
  }
  // Writing to stderr on its own is not a failure, plenty of scripts log
  // warnings there and still pass. The exit code decides.
  if (stdout && stdout.trim()) entry.stdout = capOutput(stdout);
  if (stderr && stderr.trim()) entry.stderr = capOutput(stderr);

  results[`sample${sampleNumber}`].concurrency[`${instanceNumber}`] = entry;

  if (entry.status === 'success') {
    debug(`end - sample: ${sampleNumber}, instance: ${instanceNumber}, took ${entry.words}`);
  } else {
    debug(
      `${entry.status} - sample: ${sampleNumber}, instance: ${instanceNumber}, ` +
      `exit code: ${entry.exitCode}, error: ${entry.error}`
    );
  }
  if (onInstanceLog) {
    onInstanceLog({
      event: 'end',
      sample: sampleNumber,
      instance: instanceNumber,
      status: entry.status,
      exitCode: entry.exitCode,
      durationMs: entry.time,
      error: entry.error || null,
    });
  }

  return entry;
};

const doConcurrency = async ({ results, samplesCount, concurrencyRequested, file, timeout, delay, onInstanceLog }) => {
  const promisesArray = [];

  for (let i = 0; i < concurrencyRequested; i += 1) {
    promisesArray.push(
      executeTheCommand({
        file,
        concurrencyCount: i,
        results,
        samplesCount,
        timeout,
        delay,
        onInstanceLog,
      })
    );
  }

  // Instance failures are recorded in the results, they do not stop the
  // rest of the sample from running or being reported.
  return Promise.all(promisesArray);
};

const summarize = (results) => {
  const summary = { total: 0, succeeded: 0, failed: 0, timedOut: 0 };
  Object.keys(results).forEach((key) => {
    if (!key.startsWith('sample')) return;
    const concurrency = results[key].concurrency || {};
    Object.values(concurrency).forEach((entry) => {
      summary.total += 1;
      if (entry.status === 'success') summary.succeeded += 1;
      else if (entry.status === 'timeout') summary.timedOut += 1;
      else summary.failed += 1;
    });
  });
  return summary;
};

const doAnotherSample = async (options) => {
  const {
    concurrencyRequested,
    file,
    samplesRequested,
    results,
    timeout,
    delay,
    onInstanceLog,
  } = options;
  let { samplesCount } = options;

  if (samplesCount < samplesRequested) {
    startSampleLogPerformance(results, samplesCount);
    await doConcurrency({ results, samplesCount, concurrencyRequested, file, timeout, delay, onInstanceLog });
    stopSampleLogPerformance(results, samplesCount);
    samplesCount += 1;
    return doAnotherSample({ ...options, samplesCount });
  }

  results.summary = summarize(results);
  return results;
};

function startplaywrightLoadTest(paramOptions) {
  const options = Object.assign({}, defaultOptions, paramOptions);
  checkNonNegativeNumber('timeout', options.timeout);
  checkNonNegativeNumber('delay', options.delay);
  if (!options.results) options.results = {};
  return doAnotherSample(options);
}

module.exports = startplaywrightLoadTest;
