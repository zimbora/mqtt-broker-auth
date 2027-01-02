// Lets a denied publish be discarded without disconnecting the client.
// aedes closes MQTT 3.x connections when authorizePublish fails with an error, so the hook
// marks the packet with markDropped() and calls back without an error instead; the
// QoS acknowledgement is still sent but the message is never published.
const DROPPED = Symbol('dropped');

function markDropped(packet) {
  packet[DROPPED] = true;
}

function installPublishDrop(aedes) {
  const publish = aedes.publish.bind(aedes);
  aedes.publish = (packet, client, done) => {
    if (packet && packet[DROPPED]) {
      const callback = typeof client === 'function' ? client : done;
      return callback ? callback() : undefined;
    }
    return publish(packet, client, done);
  };
}

module.exports = { markDropped, installPublishDrop };
