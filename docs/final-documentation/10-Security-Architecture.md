# 10 Security Architecture

## Network controls (PT, existing)
- VLAN segmentation (home/iot/security/servers/guest/mgmt).
- Inter-VLAN routing via CORE-SW SVIs; edge NAT/ACL on HOME-RTR.
- Guest isolation; server restrictions; SSH management on network devices.
- Port security on access ports (per configs).

## CloudGuard detection (M4, R1-R8) - preserve
- R2: 5 failed auth / 5 min (as implemented).
- R4: payload > 4096 bytes (as implemented).
- R5: >10 connections/60 s (as implemented).
- R1/R3/R6/R7/R8 schema/auth/topic/identity rules as implemented.
Risk scoring is deterministic in code; optional ML is separate (`ai/`).

## Data/secret handling
- No secrets/certs/passwords committed. The EC2 consumer keeps `DATABASE_URL` and MQTT client settings in `consumer/.env` (chmod 600, not in git).
- Use existing Pi/EC2 certs for MQTT TLS. Do not print secrets.
- RDS access uses TLS with the AWS RDS CA bundle and the RDS DNS hostname (verification on); no IP-based connections.

## Transport
- Pi -> AWS IoT Core: MQTT over TLS 8883 with X.509 certs (proven live).
- AWS IoT Core -> EC2: MQTT over TLS 8883, clientId `CloudGuard-M4-Consumer-01`, topic `CloudGuard/test/events` (proven live).
- PT -> Pi: local network HTTP (`SBC RealHTTPClient`) on trusted lab LAN; add a shared token if exposed beyond the lab.

## Logging/audit
- The consumer logs `recv`/`consume` with eventId and stores events in `security_event`; M2 also has `audit_log`.
- Bridge logs eventUid, deviceId, topic, publish result; no payload secrets.

## Known gaps
- Host hardening of Pi/EC2 and RDS network rules not verified.
- Bridge and consumer are systemd services with MQTT auto-reconnect; full host reboot and log rotation were not tested.
- PT Conditions forwarding coverage for 35 devices is unproven (PoC uses one SBC).
