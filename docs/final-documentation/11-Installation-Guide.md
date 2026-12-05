# 11 Installation Guide

## Windows (this repo / local proof)
Prereqs: Node.js 24+, Python 3.11+ (for ML/tools), Git.

```powershell
cd C:\Users\UseR\CloudGuard-IoT
# no npm install required for M4 tests / local proof / dashboard (no package.json deps)
node --version
python --version
```

## Packet Tracer
- Install Cisco Packet Tracer 9.0.1.x.
- Open `packet-tracer\CloudGuard-SmartHome.pkt`.
- On outdated script prompt choose **Yes**.

## Raspberry Pi (as deployed)
```bash
# project already exists: /home/khaled/cloudguard-bridge
# uses aws-iot-device-sdk-v2 and the existing certs/ (do NOT generate random certs)
cd /home/khaled/cloudguard-bridge
npm install aws-iot-device-sdk-v2
node bridge.js
```

## EC2 (as deployed)
```bash
cd /home/ec2-user/cloudguard/consumer
npm install aws-iot-device-sdk-v2 pg
# rds-ca.pem: AWS RDS global bundle
curl -sS https://truststore.pki.rds.amazonaws.com/global/global-bundle.pem -o rds-ca.pem
# .env holds DATABASE_URL + MQTT_CLIENT_ID_CONSUMER=CloudGuard-M4-Consumer-01 + MQTT_TOPIC=CloudGuard/test/events (chmod 600)
node consumer.mts
```
The EC2 certificate must have an IoT policy allowing its clientId and topic.

## PostgreSQL RDS
- Uses the existing M2 schema; **no migration is applied** (`db/migrations/001_init_cloudguard.sql` is an unapplied alternative).
- Connect with the RDS DNS hostname and the AWS RDS CA bundle (TLS verification on).
