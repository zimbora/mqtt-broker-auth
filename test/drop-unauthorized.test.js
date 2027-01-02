'use strict';

const { strict: assert } = require('assert');
const sinon = require('sinon');
const { markDropped, installPublishDrop } = require('../src/mqtt/drop-unauthorized.js');

describe('drop-unauthorized', () => {
  let aedes, original;

  beforeEach(() => {
    original = sinon.stub().callsFake((p, c, d) => (typeof c === 'function' ? c : d)?.());
    aedes = { publish: original };
    installPublishDrop(aedes);
  });

  it('does not publish a dropped packet and still completes', () => {
    const packet = { topic: 'a/b' };
    markDropped(packet);
    const done = sinon.stub();
    aedes.publish(packet, { id: 'c' }, done);
    assert.equal(original.called, false);
    assert.equal(done.calledOnce, true);
    const done2 = sinon.stub();
    aedes.publish(packet, done2);
    assert.equal(done2.calledOnce, true);
    assert.doesNotThrow(() => aedes.publish(packet, null));
  });

  it('publishes regular packets unchanged', () => {
    const client = { id: 'c' };
    const done = sinon.stub();
    aedes.publish({ topic: 'a/b' }, client, done);
    assert.equal(original.calledOnce, true);
    assert.equal(original.firstCall.args[1], client);
    assert.equal(done.calledOnce, true);
  });
});
