# 17 Known Limitations

1. **No proven central IoT state extraction from PT.** Registration Server shows states in GUI, but no documented external API; MCP Script Engine has `ioeProcess/ioeManager` undefined. Cannot read all 35 device states programmatically without unsupported probing.
2. **No PT IoT script modification allowed/used.** Per-device telemetry forwarding via script edits was not done.
3. **PT event forwarding PoC uses an SBC device, not IoT Conditions.** PT IoT Conditions have no external HTTP action, so the PoC uses one SBC (`PT-SBC-POC-DOOR`) with `RealHTTPClient`; the 35 IoT device scripts were not modified.
4. **Pi/EC2 were not reachable by SSH from Windows.** All remote steps were run by the user on the Pi/EC2 consoles; the Pi HTTP port 8080 is reachable.
5. **AWS IoT policy is narrowly scoped.** The consumer certificate uses `CloudGuard-M4-Consumer-Policy` limited to clientId `CloudGuard-M4-Consumer-01` and topic `CloudGuard/test/events`; subscribing to `CloudGuard/#` is denied.
6. **Persistence is service-based but reboot was not exercised.** Pi bridge and EC2 consumer run as systemd services (`enabled` + `active`, `Restart=always`) and `systemctl restart` was verified; a full host reboot, network-drop reconnect, and log rotation were not tested. The EC2 unit pins a nvm Node v24 absolute path: removing/upgrading that version breaks the unit until the path is updated.
7. **Local E2E proof uses SQLite.** It proves the code chain and real DB write/read, while the full chain is additionally proven against PostgreSQL RDS.
8. **Attack realism is limited.** The first HIGH proof was fault injection (SBC declared the rule fields). The second (bridge v3) is stronger: the Pi measured `payloadSizeBytes=5115` and set `authorizationResult=denied` for `format_flash` from the real HTTP request, producing `incident` `76cfe257-...`. It is still a simulated compromised-device request sent from PT SBC, not an observed external attacker. R2/R5 sequence rules remain covered by the 112 unit tests, not live PT events.
9. **Dashboard is local-only.** It reads the local SQLite proof DB; no RDS-backed production dashboard.
10. **Packet-tracer folder is uncommitted.** Existing project state.
11. **Pi IP is not fixed.** The Pi address changed during testing (`10.13.233.103` -> `10.130.5.103`); the SBC target and docs must follow the current IP/DHCP lease.
12. **End-to-end status: PROVEN.** PT->Pi->AWS IoT Core->EC2 M4->RDS proven with a real PT event (`security_event` `45f17d2a-c43c-4f64-8403-24a5dd381721`).
