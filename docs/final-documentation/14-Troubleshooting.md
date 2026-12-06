# 14 Troubleshooting

## PT
- Outdated script warning: choose **Yes**.
- IoT device not registered: check IOT-REG-SRV Registration Server service, device IoT server field/IP, cable/VLAN/DHCP.
- No states visible: confirm device registered and on correct VLAN; use GUI Home page.
- MCP bridge not connected: PT Extensions -> MCP Control Center open; check `pt_bridge_status`.

## Pi bridge
- SSH timeout: verify network/VPN, IP, key/auth, firewall.
- MQTT connect fails: verify endpoint/port 8883, cert/key/CA paths, clientId policy, clock/time.
- No events received: verify SBC can reach Pi IP/port; check `/home/khaled/cloudguard-bridge/bridge.log`.
- `EADDRINUSE 0.0.0.0:8080` after restart: an old process still holds the port. Find it with `ss -ltnp | grep 8080` and `kill <pid>`.
- PT returns 504/502: bridge retries 3× and recreates the MQTT connection; check `bridge.log` for `reconnect`/`connect_error`. If MQTT stays down, check policy/certs, then `sudo systemctl restart cloudguard-bridge`. A 504 can also mean the SBC HTTP timeout elapsed while the bridge was waiting for MQTT reconnect; confirm whether `publish ok` appears in `bridge.log` and whether the event reached RDS.

## AWS IoT Core
- Publish rejected: check policy allows iot:Connect/Publish/Subscribe for client/topic.
- No message on consumer: confirm topic match and subscription/rule.
- `AWS_ERROR_MQTT_UNEXPECTED_HANGUP` with valid TLS (`openssl` verify 0): the certificate has no policy, or the policy clientId/topic does not match. The policy must name the exact clientId and topic used by the consumer.

## EC2/M4
- `cloudguard-m4` fails with a syntax error mentioning `Node.js v18`: systemd used `/usr/bin/node`. Point `ExecStart` to the Node v24 path (`command -v node`), then `daemon-reload` + `restart`.
- Consumer running but no DB rows: check subscription topic, parsing errors, RDS connectivity, DB creds/SG.
- `ck_device_type` violation: M2 allows `^[A-Z][A-Z0-9_]{1,29}$`; use `IOT_DEVICE`, not `IoT`.
- Duplicates: the consumer checks `security_event.raw_payload->>'eventUid'` before insert (M2 has no `raw_events`).

## RDS
- Connection fails: security group/VPC, SSL required, creds, port 5432.
- `SELF_SIGNED_CERT_IN_CHAIN`: use the AWS RDS global CA bundle (`https://truststore.pki.rds.amazonaws.com/global/global-bundle.pem`) with `rejectUnauthorized: true`.
- `ERR_TLS_CERT_ALTNAME_INVALID` when connecting by IP: the RDS cert has DNS names only; connect with the RDS hostname and keep TLS verification on.
- Migration fails: inspect SQL error; migration is additive (IF NOT EXISTS).

## Local proof
- `node:sqlite` missing: use Node 24+.
- tsx ESM/CJS issue: run with `npx tsx ...` (script uses `main()` wrapper).
