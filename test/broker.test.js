'use strict';

const { strict: assert } = require('assert');
const { readFileSync } = require('fs');
const { createServer, connect } = require('net');
const { join } = require('path');
const { runInNewContext } = require('vm');
const { EventEmitter, once } = require('events');
const { Aedes } = require('aedes');
const mqtt = require('mqtt-packet');
const sinon = require('sinon');

describe('broker publish authorization', () => {
  let broker, server, socket, packets, auth, kafka, errors;

  beforeEach(async () => {
    auth = {
      init() {},
      checkUser: sinon.stub().resolves({ level: 5 }),
      checkSubscribeAuthorization: sinon.stub().resolves(true),
      checkPublishAuthorization: sinon.stub().resolves(false),
    };
    kafka = {
      init: async () => {},
      publishMessage: sinon.stub().resolves(),
    };
    let brokerReady;
    const ready = new Promise((resolve) => { brokerReady = resolve; });
    const listener = { on() {}, listen() {} };
    const mocks = {
      cluster: { worker: { id: 1 }, isMaster: false },
      aedes: {
        Aedes: {
          createBroker: async () => {
            broker = await Aedes.createBroker();
            brokerReady(broker);
            return broker;
          },
        },
      },
      net: { createServer: () => listener },
      http: { createServer: () => listener },
      'websocket-stream': { createServer() {} },
      './config': { port: {}, mongodb: {} },
      './src/auth/auth.js': auth,
      './src/kafka/kafka.js': kafka,
      'mqemitter-mongodb': () => undefined,
      'aedes-persistence-mongodb': () => undefined,
    };
    runInNewContext(readFileSync(join(__dirname, '../index.js'), 'utf8'), {
      require: (name) => Object.hasOwn(mocks, name) ? mocks[name] : require(name),
      process: new EventEmitter(),
      console: { log() {}, error() {} },
      Buffer,
    });
    await ready;
    // index.js installs its hooks right after createBroker resolves
    await new Promise((resolve) => setImmediate(resolve));
    errors = [];
    broker.on('clientError', (client, error) => errors.push(error));
    server = createServer(broker.handle);
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    socket = connect(server.address().port, '127.0.0.1');
    const parser = mqtt.parser();
    packets = new EventEmitter();
    parser.on('packet', (packet) => packets.emit(packet.cmd, packet));
    socket.on('data', (data) => parser.parse(data));
    await exchange({
      cmd: 'connect', protocolId: 'MQTT', protocolVersion: 4,
      clientId: 'publisher', username: 'admin', password: Buffer.from('test'),
      clean: true, keepalive: 0,
    }, 'connack');
  });

  afterEach(async () => {
    if (socket) socket.destroy();
    if (broker) await new Promise((resolve) => broker.close(resolve));
    if (server) await new Promise((resolve) => server.close(resolve));
  });

  function send(packet) {
    socket.write(mqtt.generate(packet));
  }

  function exchange(packet, response) {
    const reply = once(packets, response);
    send(packet);
    return reply.then(([result]) => result);
  }

  async function publish(qos, topic = 'private/topic') {
    const packet = {
      cmd: 'publish', topic, payload: Buffer.from('blocked'),
      qos, retain: true, messageId: 7,
    };
    if (qos === 0) {
      send(packet);
    } else if (qos === 1) {
      assert.equal((await exchange(packet, 'puback')).messageId, 7);
    } else {
      assert.equal((await exchange(packet, 'pubrec')).messageId, 7);
      assert.equal((await exchange({
        cmd: 'pubrel', qos: 1, messageId: 7,
      }, 'pubcomp')).messageId, 7);
    }
    await exchange({ cmd: 'pingreq' }, 'pingresp');
  }

  for (const qos of [0, 1, 2]) {
    it(`drops denied QoS ${qos} publishes and keeps processing packets`, async () => {
      await exchange({
        cmd: 'subscribe', qos: 1, messageId: 1,
        subscriptions: [{ topic: 'private/#', qos: 0 }],
      }, 'suback');
      const received = sinon.spy();
      packets.on('publish', received);
      const published = sinon.spy();
      broker.on('publish', published);

      await publish(qos);
      await publish(qos);
      assert.equal(received.callCount, 0);
      assert.equal(published.callCount, 0);
      assert.equal(kafka.publishMessage.callCount, 0);
      const retained = [];
      for await (const packet of broker.persistence.createRetainedStream('#')) {
        retained.push(packet);
      }
      assert.equal(retained.length, 0);
      assert.deepEqual(errors, []);
      assert.equal(broker.clients.publisher.connected, true);

      auth.checkPublishAuthorization.resolves(true);
      const delivery = once(packets, 'publish');
      const publication = once(broker, 'publish');
      await publish(qos);
      assert.equal((await delivery)[0].topic, 'private/topic');
      await publication;
      assert.equal(kafka.publishMessage.callCount, 1);
    });
  }

  it('discards reserved topics even for an authorized user', async () => {
    auth.checkPublishAuthorization.resolves(true);
    await publish(1, '$SYS/other-broker/heartbeat');
    assert.equal(auth.checkPublishAuthorization.callCount, 0);
    assert.equal(kafka.publishMessage.callCount, 0);
    assert.deepEqual(errors, []);
  });

  it('fails closed without disconnecting when authorization rejects', async () => {
    auth.checkPublishAuthorization.rejects(new Error('database unavailable'));
    await publish(2);
    assert.equal(kafka.publishMessage.callCount, 0);
    assert.deepEqual(errors, []);
  });

  it('discards publishes when client credentials are missing', async () => {
    delete broker.clients.publisher._parser.settings.password;
    await publish(1);
    assert.equal(auth.checkPublishAuthorization.callCount, 0);
    assert.equal(kafka.publishMessage.callCount, 0);
  });

  it('preserves broker-generated publishes', async () => {
    await new Promise((resolve, reject) => {
      broker.publish({ topic: 'internal/topic', payload: 'server' }, (error) => {
        if (error) reject(error);
        else resolve();
      });
    });
    assert.equal(auth.checkPublishAuthorization.callCount, 0);
    assert.equal(kafka.publishMessage.callCount, 1);
  });

  it('does not forward to closed clients or repeat closed-connection errors', async () => {
    const client = broker.clients.publisher;
    await new Promise((resolve) => client.close(resolve));
    const packet = { topic: 'private/topic', payload: Buffer.from('message'), qos: 0 };
    for (let i = 0; i < 10; i++) {
      await new Promise((resolve) => client.deliver0(packet, resolve));
    }
    assert.deepEqual(errors, []);
    assert.equal(broker.authorizeForward({ closed: false }, packet), packet);
  });
});
