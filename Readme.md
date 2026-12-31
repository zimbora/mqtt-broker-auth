
# Aedes-MQTT-Broker

MQTT broker working in cluster mode. Number of workers can be set using WORKERS var env.

## TODO
- Implement TLS for MQTT and WebSocket connections (MQTTS/WSS).
- Fix and test level-4 project authorization using the client ID returned by the database lookup.
- Replace shared user-type MQTT passwords with securely stored, per-client/device credentials, and verify credentials during authorization.
- Add a maintained MySQL schema and migration/setup instructions to this repository.
- Add broker-level tests for connection authentication and publish/subscribe authorization.

## Working mode

The broker starts `WORKERS` worker processes (3 by default), replacing workers
that exit. Each worker accepts MQTT over TCP on `MQTT_PORT` (1883 by default)
and MQTT over WebSocket on `WS_PORT` (8888 by default). Workers use Redis or
MongoDB for message distribution and persistence, and MySQL for authentication
and authorization. Kafka forwarding is optional; see [Kafka integration](KAFKA_INTEGRATION.md).

### Connection authentication and passwords

The MQTT username is a user **type** in the MySQL `users` table. On connection,
the supplied MQTT password is compared directly with `users.password` for that
type; the broker does not hash the supplied password or verify a password hash.
For the `device` type, the MQTT client ID must also match `devices.uid`. For the
`client` type, it must match `clients.nick`. Other user types are accepted at
connection only when their user level is at least 4. Device and client
credentials are therefore shared by user type, not checked against an
individual device's `psk` or a separate client password.

The MQTT password is distinct from `DB_PWD`, which the broker uses to connect
to MySQL. Topic authorization looks up the user level by type and does not
recheck the MQTT password.

The broker's MQTT and WebSocket listeners do not provide TLS. Protect them with
a TLS-terminating proxy and avoid exposing the unencrypted connections or
database to untrusted networks.

### Publish and subscribe authorization

Topics are interpreted as `<project>/<device-uid>/...`: the first segment is
the project name and the second is the device UID. There is no `uid:` prefix
requirement. The broker checks authorization separately for each publish and
subscription:

- User level 5 permits both operations, except publishing to reserved `$SYS`
  topics.
- User level 4 attempts to check `projectPermissions` for the client and
  project. The current client lookup returns `client_id`, but this check uses
  `client.id`, so project access may not be granted as intended.
- For other levels, a `device` may publish or subscribe when the topic UID
  matches the project's configured UID prefix and length and exists in
  `devices`. This check does not compare the topic UID with the connecting
  device's client ID.
- For other levels, a `client` needs an entry in `permissions` for its client ID
  and the topic's device UID. Permission level greater than 0 permits
  subscription; level greater than 1 permits publishing.

Unauthorized publishes are silently discarded without closing the MQTT connection.
QoS 1/2 acknowledgments confirm protocol processing, not permission to publish.
Discarded messages are not delivered to subscribers, retained, or forwarded to Kafka.

## Dependencies

- mysql8.0
- mongodb
- redis
- [mqtt-devices-parser](https://github.com/zimbora/mgmt-iot-web/blob/master/mysql/schema.mwb)

## Front end
- Node service running the following [project](https://github.com/zimbora/mgmt-iot-web)

## Problems
!! messages with retain flag should be published with qos=2

## Configuration

The default configuration uses ./config/index.js file\
To use another configuration define the respective variables before call the program

Use a docker-compose file to do that:
```
version: '3.3'
services:
  redis:
    image: 'redis:latest'
    ports:
      - '6379:6379'
    expose:
      - '6379'
    volumes:
      - 'redis_data_container:/data'
  mongodb:
    image: mongo:latest
    #environment:
      #MONGO_INITDB_ROOT_USERNAME: root
      #MONGO_INITDB_ROOT_PASSWORD: rootpassword
    ports:
      - 27017:27017
    volumes:
      - mongodb_data_container:/data/db
  db:
    image: mysql:8.0
    restart: always
    environment:
      MYSQL_DATABASE: 'mqtt-aedes'
      # So you don't have to use root, but you can if you like
      MYSQL_USER: 'user'
      # You can use whatever password you like
      MYSQL_PASSWORD: 'user_pwd'
      # Password for root access
      MYSQL_ROOT_PASSWORD: 'root_pwd'
    ports:
      # <Port exposed> : < MySQL Port running inside container>
      - '3306:3306'
    expose:
      # Opens port 3306 on the container
      - '3306'
      # Where our data will be persisted
    volumes:
      - my-db:/var/lib/mysql
  mqtt:
    #build: ./mqtt-broker-auth
    image: zimbora:mqtt-broker-auth
    restart: unless-stopped
    command: node index.js
    environment:
      dev: true
      MQ: 'redis'
      PERSISTENCE: 'mongo'
      # MQTT && WebSocket
      MQTT_PORT: '1883'
      #MQTTS_PORT
      WS_PORT: '8888'
      #WSS_PORT
      # DataBase
      DB_CONN_LIMIT: 15
      DB_HOST: 'db'
      DB_PORT: '3306'
      DB_USER: 'user'
      DB_PWD: 'user_pwd'
      DB_NAME: 'mqtt-aedes'
      #CLUSTER
      WORKERS: 3
      # REDIS
      REDIS_URL: 'mongodb://127.0.0.1/aedes-clusters'
      # MONGO
      MONGO_URL: 'mongodb://127.0.0.1/aedes-clusters'
    ports:
      - '1883:1883'
      - '8888:8888'
    expose:
      # Opens ports on the container
      - '1883'
      - '8888'
    volumes:
      - .:/usr/app/mqtt/
      - /usr/app/mqtt/node_modules
    depends_on:
      - db
      - mongodb
      - redis
      - mqtt-devices-parser
# Names our volume
volumes:
  my-db:
  mongodb_data_container:
  redis_data_container:

```
