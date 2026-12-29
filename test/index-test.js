
const expect = require('ultimate-chai').expect;
const mock = require('mock-require');
const sinon = require('sinon');
const execStub = sinon.sandbox.create().stub();
mock('child_process', { execFile: execStub });

process.argv.push("--file=./test/basic.js");
process.env.DEBUG = 'playwright-loadtest'; 
const index = require('../bin');


describe('index.js', () => {
  context('testing index', () => {
    it('should call exec with command', (done) => {
      expect(execStub).to.have.been.called();
      expect(execStub).to.have.been.calledWith(process.execPath, ['./test/basic.js']);
      done();
    });
  });
});
  