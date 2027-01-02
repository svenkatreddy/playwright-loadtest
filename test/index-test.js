const expect = require('ultimate-chai').expect;
const mock = require('mock-require');
const sinon = require('sinon');
const { EventEmitter } = require('events');

// Fake child process: enough surface for index.js to run one instance.
const spawnStub = sinon.stub().callsFake(() => {
  const child = new EventEmitter();
  child.pid = 424242;
  child.stdout = new EventEmitter();
  child.stderr = new EventEmitter();
  child.kill = () => {};
  process.nextTick(() => child.emit('close', 0, null));
  return child;
});
mock('child_process', { spawn: spawnStub });

process.argv.push("--file=./test/basic.js");
process.env.DEBUG = 'playwright-loadtest';
const index = require('../bin');


describe('index.js', () => {
  context('testing index', () => {
    it('should spawn the script without a shell', (done) => {
      expect(spawnStub).to.have.been.called();
      expect(spawnStub.firstCall.args[0]).to.equal(process.execPath);
      expect(spawnStub.firstCall.args[1]).to.deep.equal(['./test/basic.js']);
      done();
    });
  });
});
