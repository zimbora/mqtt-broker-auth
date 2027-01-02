# Changelog

# 1.1.0
	Dependency upgrade (npm audit: 0 vulnerabilities)
		- aedes 0.48 -> 2.x (async `Aedes.createBroker`), persistence/mqemitter upgrades, mongodb 7
		- Node 22 in Dockerfile and workflows; mocha 12, nyc 17 (glob 7 scoped to nyc)
	Unauthorized publishes no longer disconnect the client
		The message is dropped (not delivered, not sent to Kafka) and the client is acked normally.
		Missing clientId/user/password and `$SYS` publishes still disconnect.

# 1.0.5
	!!temporary: dispatch packets to a different kafka topic
		If project is freeRTOS2 and packets keyword is detected as 3rd subpath, sends topic to a special topic inlocMsgsSniffed.
		The reason of this solution is to redirect all sniffed packets to a different topic in kafka. Allowing different servers to deal with it.
		This code is temporary until a final solution is reached.
		kafka topics retention must be supported on config file.
		Maybe its time to fork this repo for dedicated features

# 1.0.4
	Supports kafka
		If enabled, published mqtt messages started with topics defined in KAFKA_TOPICS will be dispatched to kafka

# 1.0.3
	new features (Authorization, subscribe and publish):
	 - on auth: checks if device is registered
	 - on auth: checks if client is registered
	 - on auth: don't add clients
	 - on subscribe: validates permissions (checks project, uid prefix and uid length)
	 - on publish: validates permissions (checks project, uid prefix and uid length)

# 1.0.2
	fixes vulnerability on websocket stream DOS attack - npm >= 20
	Uses node 22

# 1.0.1
	First stable version
	
# 1.0.0
	
