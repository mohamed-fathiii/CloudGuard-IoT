# 12 Configuration Guide

## Known endpoints (do not put secrets in git)
- AWS IoT endpoint: `a12el6od96irvl-ats.iot.eu-north-1.amazonaws.com`
- Region: `eu-north-1`
- MQTT topic: `CloudGuard/test/events` (test) / `cloudguard/pt/<deviceId>/events` (bridge default)
- MQTT client IDs: `CloudGuard-PT-Bridge-01` (Pi bridge), `CloudGuard-M4-Consumer-01` (EC2 consumer)
- Pi: `10.130.5.103` (current; earlier `10.13.233.103`) `/home/khaled/cloudguard-bridge`
- EC2: `13.49.223.91` `/home/ec2-user/cloudguard`
- RDS: `cloudguard-db1.c7uy2kk4edth.eu-north-1.rds.amazonaws.com` db `postgres`

## Bridge env (example; values without secrets)
```bash
MQTT_HOST=a12el6od96irvl-ats.iot.eu-north-1.amazonaws.com
MQTT_PORT=8883
MQTT_CLIENT_ID=CloudGuard-PT-Bridge-01
MQTT_TOPIC=CloudGuard/test/events
MQTT_CA=/path/to/AmazonRootCA1.pem
MQTT_CERT=/path/to/device-certificate.pem.crt
MQTT_KEY=/path/to/private.pem.key
BRIDGE_PORT=8080
```

## EC2 consumer env (example; values without secrets)
```bash
MQTT_ENDPOINT=a12el6od96irvl-ats.iot.eu-north-1.amazonaws.com
MQTT_CLIENT_ID_CONSUMER=CloudGuard-M4-Consumer-01
MQTT_TOPIC=CloudGuard/test/events
DATABASE_URL=<secret>   # keep out of git; RDS DNS hostname (not IP)
# TLS: AWS RDS global CA bundle at consumer/rds-ca.pem, verification on
```

IoT policy for the EC2 certificate (`CloudGuard-M4-Consumer-Policy`): allow `iot:Connect` on
`client/CloudGuard-M4-Consumer-01`, `iot:Subscribe` on `topicfilter/CloudGuard/test/events`,
and `iot:Receive` on `topic/CloudGuard/test/events`.

## PT SBC forwarding payload (contract)
```json
{
  "deviceId": "Door-Lock-Front",
  "eventType": "FAILED_AUTHENTICATION",
  "severity": "high",
  "occurredAt": "2026-12-05T10:00:00Z",
  "description": "Failed unlock attempts",
  "metadata": {"failedAttempts": 6, "source": "packet_tracer_sbc"}
}
```
Required: `deviceId`, `eventType`. `occurredAt` recommended (bridge adds receive time).
