# 02 Network Topology (Packet Tracer)

## Source of truth
- `packet-tracer/CloudGuard-SmartHome.pkt` (validated offline; see `packet-tracer/validate_lab.py` / README).
- Config exports: `packet-tracer/configs/CORE-SW.cfg`, `HOME-RTR.cfg`.

## Design (unchanged)
- Residential smart home, 35 IoT endpoints + infrastructure (~52 devices).
- VLANs:
  - 10 HOME_USERS 192.168.10.0/24
  - 20 SMART_IOT 192.168.20.0/24
  - 30 HOME_SECURITY 192.168.30.0/24
  - 40 SERVERS 192.168.40.0/24
  - 50 GUEST_WIFI 192.168.50.0/24
  - 99 MANAGEMENT 192.168.99.0/24
- Edge: HOME-RTR (NAT/ACL/SSH). Core: CORE-SW (SVIs/DHCP/ACL/SSH/port-security). Access: SW-HOME, SW-IOT-1/2, SW-SEC.
- WiFi: AP-TRUSTED (CloudGuard-Home, WPA2-PSK) / AP-GUEST (CloudGuard-Guest, WPA2-PSK). IoT endpoints wired; wireless association runtime.
- Servers: CLOUDGUARD-SRV 192.168.40.10 (placeholder), IOT-REG-SRV 192.168.40.11.
- Admin: ADMIN-PC 192.168.99.10. Attacker: ATTACKER-PC (guest).
- SBC-PT present in lab (IP reported in prior context: 192.168.10.102) - used as the only viable event-forwarding point without modifying IoT scripts.

## PT constraints (relevant)
- IoT Registration Server shows states in PT UI; no proven external REST/JSON state API.
- MCP Script Engine: `ioeProcess`/`ioeManager` undefined (typeof check). No safe central state read.
- Real CloudGuard R1-R8 engine is external (not executed by PT).
