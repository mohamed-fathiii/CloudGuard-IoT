# 06 AWS IoT Core

## Target configuration (provided)
- Region: `eu-north-1`
- Endpoint: `a12el6od96irvl-ats.iot.eu-north-1.amazonaws.com`
- MQTT test topic: `CloudGuard/test/events`
- Client IDs: `CloudGuard-PT-Bridge-01` (Pi bridge), `CloudGuard-M4-Consumer-01` (EC2 consumer)
- Protocol: MQTT over TLS 8883

## Status
- Proven live: Pi bridge published with `CloudGuard-PT-Bridge-01`; EC2 consumer subscribed with `CloudGuard-M4-Consumer-01` and received the message.
- Certificate `917c6824...` (EC2) is Active and attached to policy `CloudGuard-M4-Consumer-Policy`:
  - `iot:Connect` on `client/CloudGuard-M4-Consumer-01`
  - `iot:Subscribe` on `topicfilter/CloudGuard/test/events`
  - `iot:Receive` on `topic/CloudGuard/test/events`
- A certificate with no attached policy causes `AWS_ERROR_MQTT_UNEXPECTED_HANGUP` even when TLS verifies.

## Required checks (run where certs+awscli exist; Pi or admin machine)
```bash
# MQTT TLS publish test (use existing certs; do NOT print them)
mosquitto_pub --cafile <root-ca> --cert <cert> --key <key> \
  -h a12el6od96irvl-ats.iot.eu-north-1.amazonaws.com -p 8883 \
  -i CloudGuard-PT-Bridge-01 -t CloudGuard/test/events \
  -m '{"deviceId":"test-device","eventType":"TEST_EVENT","occurredAt":"2026-12-05T10:00:00Z"}'

# Subscribe (separate terminal; clientId must match its policy)
mosquitto_sub --cafile <root-ca> --cert <cert> --key <key> \
  -h a12el6od96irvl-ats.iot.eu-north-1.amazonaws.com -p 8883 \
  -i CloudGuard-M4-Consumer-01 -t 'CloudGuard/test/events' -v
```

## Routing
- No IoT Rule is used for the proven path: the EC2 consumer connects directly to AWS IoT Core and subscribes to `CloudGuard/test/events`.
- Keep existing rules/policies intact; do not replace a working rule without backup.

## Evidence captured (2026-12-05)
- Pi bridge log: `publish ok` for eventUid `fbf3f01a...fb965a7`.
- EC2 consumer log: `status: stored`, eventId `45f17d2a-c43c-4f64-8403-24a5dd381721`.
- RDS `security_event` / `risk_assessment` rows read back via psql.
