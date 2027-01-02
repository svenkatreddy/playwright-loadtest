# playwright-loadtest

[![CI](https://github.com/svenkatreddy/playwright-loadtest/actions/workflows/ci.yml/badge.svg)](https://github.com/svenkatreddy/playwright-loadtest/actions/workflows/ci.yml)

[![NPM](https://nodei.co/npm/playwright-loadtest.png?stars=true)](https://nodei.co/npm/playwright-loadtest/)

playwright-loadtest provides a simple way to launch multiple playwright instances in parallel to run a simple load test on your site.

## Installation

Install via npm:

    $ npm install -g playwright-loadtest

## Usage

To run a basic load test, just supply the name of a playwright script to run:

    $ playwright-loadtest --file=sample.js

This will run the specified playwright script once in chrome headless instance.

### Parameters

`--s` flag is to mention sample size

`--c` flag is to mention number of concurrent executions per sample

`--silent` boolean to enable or disable logs

`--outputFile` send performance results to output file

`--timeout` milliseconds an instance may run before it is killed and reported as timed out. Default is no timeout.

`--delay` milliseconds to wait between starting concurrent instances in a sample, so they ramp up instead of all starting at once. Default is 0.

    $ playwright-loadtest --s=100 --c=25 --file=sample.js
    
This will run a total of 100 runs through the specified playwright script across 25 concurrent chrome headless instances.


### Examples

    $ playwright-loadtest --file=sample.js
    
    $ playwright-loadtest --file=./test/sample.js  --s=100 --c=25
    
    $ playwright-loadtest --file=./test/sample.js  --s=100 --c=25 --silent=true
    
    $ playwright-loadtest --file=./test/sample.js  -s 100 -c 25

    $ playwright-loadtest --file=./test/sample.js  -s 100 -c 25 --outputFile=performance.json

    $ playwright-loadtest --file=./test/sample.js  -s 10 -c 5 --timeout=30000 --delay=500


### use as node module 

    const startPlaywrightLoadTest = require('playwright-loadtest');
    const results = await startPlaywrightLoadTest({
        file, // path to file
        samplesRequested: 2, // number of samples requested
        concurrencyRequested: 2, // number of concurrency requested
        timeout: 30000, // optional, kill an instance after this many milliseconds
        delay: 500, // optional, stagger instance starts by this many milliseconds
        onInstanceLog: (event) => console.log(event), // optional, called on instance start and end
    });
    console.log(results);
    
   
## Feedback   

please provide feedback or feature requests using issues link


## Results and failures

Every instance is reported in the results under its sample, with its timing
plus a `status` of `success`, `failed`, or `timeout`, its `exitCode`, and the
`error`, `stdout`, and `stderr` when there are any. Captured output is capped at 2,000 characters per stream, longer output ends with `... (truncated)`. Writing to stderr alone
does not fail an instance, the exit code decides. A `summary` at the end of
the results counts how many instances succeeded, failed, and timed out.

The command line tool exits with code 1 when any instance fails or times out,
and 0 when everything passes, so it can gate a CI job.

Logs for each instance start and end are printed unless `--silent` is true. `--silent=false` keeps them on.
