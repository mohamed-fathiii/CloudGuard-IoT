# CloudGuard IoT — Smart Home Packet Tracer Lab

A residential smart-home network for the CloudGuard IoT cybersecurity project,
built as a real Cisco Packet Tracer `.pkt` file.

| | |
|---|---|
| **Lab file** | [`CloudGuard-SmartHome.pkt`](CloudGuard-SmartHome.pkt) |
| **Devices** | 52 (35 IoT endpoints + 17 infrastructure/user devices) |
| **Links** | 49 copper links |
| **VLANs** | 10, 20, 30, 40, 50, 99 |
| **Container** | `PACKETTRACER5` (opens in Packet Tracer 5.3.3 – 9.0.1) |
| **Generator** | `pkt-core 0.2.2` (offline, no Packet Tracer required) |
| **Offline checks** | `pkt audit` PASSED · `open_lab` 52 devices / 49 links · validator PASSED · byte-exact round-trip |

> **Honest status:** the file is generated and validated offline. Packet Tracer is
> not installed in the build environment, so GUI rendering, device boot,
> forwarding, wireless association and IoT-server behaviour must be confirmed by
> opening the file on a machine with Packet Tracer. This build also embeds the
> room layout, WPA2 profiles, IoT server database and 4 automation rules;
> remaining GUI/runtime steps are in [§11](#11-open-and-verify-in-packet-tracer).

---

## 1. Deliverables map

| Requested deliverable | Where |
|---|---|
| Complete `.pkt` project | `CloudGuard-SmartHome.pkt` |
| Full smart-home topology | [§2](#2-logical-topology), [§3](#3-room-layout) |
| Room-based device layout | [§3](#3-room-layout), device coordinates in `build_lab.py` |
| Logical network diagram | [§2](#2-logical-topology) |
| VLAN configuration | [§5](#5-vlan-and-ip-plan), `configs/CORE-SW.cfg` |
| IP addressing plan | [§5](#5-vlan-and-ip-plan) |
| Router and switch configurations | `configs/*.cfg`, embedded in the `.pkt` |
| ACL policies | [§6](#6-acl-policy), `configs/CORE-SW.cfg`, `configs/HOME-RTR.cfg` |
| IoT device configuration | [§4](#4-device-inventory), [§7](#7-iot-registration-and-automation) |
| Smart automation scenarios | [§7](#7-iot-registration-and-automation) |
| Cybersecurity test scenarios | [§9](#9-cybersecurity-test-scenarios) |
| Testing and validation report | [§10](#10-validation-report) |
| Known Packet Tracer limitations | [§12](#12-known-packet-tracer-limitations) |
| External CloudGuard integration | [§13](#13-external-cloudguard-integration) |
| Rebuild / re-validate | [§14](#14-rebuild) |

---

## 2. Logical topology

```mermaid
flowchart LR
  NET((INTERNET<br/>Cloud-PT)) ---|198.51.100.0/30| ISP[ISP-RTR<br/>2911]
  ATT[ATTACKER-PC<br/>203.0.113.66] ---|203.0.113.0/24| ISP
  ISP ---|192.0.2.0/30| HOME[HOME-RTR<br/>2911<br/>NAT + WAN ACL]
  HOME ---|10.0.0.0/30| CORE[CORE-SW<br/>3560-24PS<br/>L3 + DHCP + ACL]
  CORE ---|trunk 10,20,30,40,50,99| SW1[SW-IOT-1<br/>2960-24TT]
  SW1 ---|trunk 20,30| SW2[SW-IOT-2<br/>2960-24TT]
  SW1 --- IOT1[20 IoT devices<br/>VLAN 20 / 30]
  SW2 --- IOT2[15 IoT devices<br/>VLAN 20 / 30]
  CORE ---|VLAN 10| AP1[AP-TRUSTED<br/>CloudGuard-Home]
  CORE ---|VLAN 50| AP2[AP-GUEST<br/>CloudGuard-Guest]
  CORE ---|VLAN 40| CG[CLOUDGUARD-SRV<br/>192.168.40.10]
  CORE ---|VLAN 40| IOTSRV[IOT-REG-SRV<br/>192.168.40.11]
  CORE ---|VLAN 99| ADMIN[ADMIN-PC<br/>192.168.99.10]
  CORE ---|VLAN 10| USERS[Desktop / Laptop]
  CORE ---|VLAN 50| GUEST[Guest laptop]
```

**Design choice.** Packet Tracer's Home Gateway / DLC100 cannot provide the
VLAN tagging, multiple SSIDs and extended ACLs this lab needs, so the prompt's
allowed alternative is used: a Cisco 3560 L3 core, two 2960 access switches and
two AccessPoint-PT devices. This is documented again in
[§12](#12-known-packet-tracer-limitations).

---

## 3. Room layout

Devices are placed in room clusters on the Packet Tracer logical canvas. Each
room has a coloured outline and a canvas note with its name and VLANs, so the
topology reads as a small floor plan. Device names are room-prefixed too.

| Room / area | Canvas region (x, y) | Devices |
|---|---|---|
| Living Room | 80–540, 80–340 | TV, light, fan, AC, speaker, motion, temperature |
| Kitchen | 580–1040, 80–340 | Fridge, washer, coffee maker, smoke, gas/CO, temperature, humidity, water leak |
| Master Bedroom | 1080–1480, 80–340 | Light, AC, motion, window/curtain, temperature |
| Secondary Bedroom | 1520–1860, 80–300 | Smart LED, AC, window/curtain |
| Bathroom | 80–460, 380–620 | Water leak, humidity, light |
| Garage | 500–840, 380–620 | Garage door, motion, siren |
| Main Entrance | 880–1220, 380–620 | CCTV camera, door lock, doorbell/access reader |
| Garden / Outdoor | 1260–1600, 380–620 | Irrigation, soil moisture, outdoor temperature |
| Wireless / equipment / WAN | 500–1900, 700–1080 | APs, phone, tablet, guest laptop, IoT switches, routers, core, servers, admin PC, attacker |

The wireless users sit next to their APs (phone and tablet beside
`AP-TRUSTED`, guest laptop beside `AP-GUEST`). The equipment/WAN row below the
house is not a physical room; it keeps cables short and the canvas readable.
Cables from the upper rooms still cross the lower rooms because Packet Tracer
draws straight copper links; use the Physical view when a cleaner cabling
picture is needed.

---

## 4. Device inventory

### 4.1 IoT endpoints (35)

All endpoints are DHCP clients on VLAN 20 (smart devices) or VLAN 30 (security
devices), connected by copper to `SW-IOT-1` or `SW-IOT-2`.

| Room | Device | Packet Tracer model | VLAN | Switch port | Real-world mapping |
|---|---|---|---|---|---|
| Living | TV-Living | Appliance(0) | 20 | SW-IOT-1 Fa0/1 | Smart TV proxy (PT has no TV with a NIC) |
| Living | Light-Living | Light | 20 | SW-IOT-1 Fa0/2 | Smart light |
| Living | Fan-Living | Fan | 20 | SW-IOT-1 Fa0/3 | Smart ceiling fan |
| Living | AC-Living | Air Conditioner | 20 | SW-IOT-1 Fa0/4 | Smart AC |
| Living | Speaker-Living | Home Speaker | 20 | SW-IOT-1 Fa0/5 | Smart speaker |
| Living | Motion-Living | Motion Detector | 30 | SW-IOT-1 Fa0/6 | Motion sensor |
| Living | Temp-Living | Temperature Monitor | 20 | SW-IOT-1 Fa0/7 | Temperature sensor |
| Kitchen | Fridge-Kitchen | Appliance(0) | 20 | SW-IOT-1 Fa0/8 | Smart refrigerator proxy |
| Kitchen | Washer-Kitchen | Appliance(0) | 20 | SW-IOT-1 Fa0/9 | Smart washing machine proxy |
| Kitchen | Coffee-Kitchen | Appliance(0) | 20 | SW-IOT-1 Fa0/10 | Smart coffee maker proxy |
| Kitchen | Smoke-Kitchen | Smoke Detector | 30 | SW-IOT-1 Fa0/11 | Smoke detector |
| Kitchen | Gas-Kitchen | CO Detector | 30 | SW-IOT-1 Fa0/12 | Gas / CO detector |
| Kitchen | Temp-Kitchen | Temperature Monitor | 20 | SW-IOT-1 Fa0/13 | Temperature sensor |
| Kitchen | Humidity-Kitchen | Humidity Monitor | 20 | SW-IOT-1 Fa0/14 | Humidity sensor |
| Kitchen | Leak-Kitchen | Water Level Monitor | 30 | SW-IOT-1 Fa0/15 | Water leak detector |
| Master | Light-Master | Light | 20 | SW-IOT-1 Fa0/16 | Smart light |
| Master | AC-Master | Air Conditioner | 20 | SW-IOT-1 Fa0/17 | Smart AC |
| Master | Motion-Master | Motion Detector | 30 | SW-IOT-1 Fa0/18 | Motion sensor |
| Master | Window-Master | Window | 20 | SW-IOT-1 Fa0/19 | Smart curtains / window actuator |
| Master | Temp-Master | Temperature Monitor | 20 | SW-IOT-1 Fa0/20 | Temperature sensor |
| Secondary | Light-Secondary | Smart LED | 20 | SW-IOT-2 Fa0/1 | Smart light |
| Secondary | AC-Secondary | Air Conditioner | 20 | SW-IOT-2 Fa0/2 | Smart AC |
| Secondary | Window-Secondary | Window | 20 | SW-IOT-2 Fa0/3 | Smart curtains / window actuator |
| Bathroom | Leak-Bath | Water Level Monitor | 30 | SW-IOT-2 Fa0/4 | Water leak detector |
| Bathroom | Humidity-Bath | Humidity Monitor | 20 | SW-IOT-2 Fa0/5 | Humidity sensor |
| Bathroom | Light-Bath | Light | 20 | SW-IOT-2 Fa0/6 | Smart light |
| Garage | GarageDoor-Garage | Garage Door | 30 | SW-IOT-2 Fa0/7 | Garage door actuator |
| Garage | Motion-Garage | Motion Detector | 30 | SW-IOT-2 Fa0/8 | Motion sensor |
| Garage | Siren-Garage | Siren | 30 | SW-IOT-2 Fa0/9 | Alarm siren |
| Entrance | Camera-Entrance | Webcam | 30 | SW-IOT-2 Fa0/10 | CCTV camera |
| Entrance | DoorLock-Entrance | Door | 30 | SW-IOT-2 Fa0/11 | Smart door lock |
| Entrance | Doorbell-Entrance | RFID Reader | 30 | SW-IOT-2 Fa0/12 | Doorbell / access reader proxy |
| Garden | Irrigation-Garden | Lawn Sprinkler | 20 | SW-IOT-2 Fa0/13 | Smart irrigation |
| Garden | Soil-Garden | Water Level Monitor | 20 | SW-IOT-2 Fa0/14 | Soil moisture probe proxy |
| Garden | Temp-Garden | Temperature Monitor | 20 | SW-IOT-2 Fa0/15 | Outdoor temperature sensor |

**Substitutions.** Packet Tracer has no models for a smart TV, refrigerator,
washing machine, coffee maker, doorbell, glass-break sensor, water valve, robot
vacuum or pet feeder. The closest working models are used and named for the real
device. `Appliance(0)` is reused four times because PT has no white-goods
models; each instance is a distinct logical appliance. This is a PT limitation,
not an attempt to inflate the count.

### 4.2 Infrastructure and user devices (17)

| Device | Model | VLAN | IP | Role |
|---|---|---|---|---|
| INTERNET | Cloud-PT | — | — | Internet cloud symbol |
| ISP-RTR | 2911 | — | 198.51.100.1/30, 192.0.2.1/30, 203.0.113.1/24 | ISP edge |
| HOME-RTR | 2911 | — | 192.0.2.2/30 (WAN), 10.0.0.1/30 (LAN) | Home edge, NAT, WAN ACL |
| CORE-SW | 3560-24PS | 10/20/30/40/50/99 | 192.168.10.1 … 192.168.99.1 | L3 core, DHCP, ACLs |
| SW-IOT-1 | 2960-24TT | 20/30 | — | IoT access switch 1 |
| SW-IOT-2 | 2960-24TT | 20/30 | — | IoT access switch 2 |
| AP-TRUSTED | AccessPoint-PT | 10 | 192.168.10.2 | Trusted Wi-Fi |
| AP-GUEST | AccessPoint-PT | 50 | 192.168.50.2 | Guest Wi-Fi |
| CLOUDGUARD-SRV | Server-PT | 40 | 192.168.40.10 | CloudGuard backend placeholder |
| IOT-REG-SRV | Server-PT | 40 | 192.168.40.11 | IoT registration server |
| ADMIN-PC | PC-PT | 99 | 192.168.99.10 | Network administration |
| DESKTOP-USER | PC-PT | 10 | DHCP | Home desktop |
| LAPTOP-USER | Laptop-PT | 10 | DHCP | Home laptop |
| GUEST-LAPTOP | Laptop-PT | 50 | DHCP | Guest client |
| SMARTPHONE-USER | SMARTPHONE-PT | 10 | DHCP (when associated) | Wireless client |
| TABLET-USER | TabletPC-PT | 10 | DHCP (when associated) | Wireless client |
| ATTACKER-PC | PC-PT | — | 203.0.113.66/24 | External attacker |

> The smartphone and tablet are wireless-only models. Their SSID, WPA2-PSK
> key and current profile are embedded, and they are placed next to
> `AP-TRUSTED`; the guest laptop is next to `AP-GUEST`. Association is still a
> Packet Tracer runtime state, so if the client does not connect automatically
> after boot, open the client's Wireless GUI and click **Connect** once. See
> [§11](#11-open-and-verify-in-packet-tracer).

---

## 5. VLAN and IP plan

| VLAN | Name | Network | Gateway (Core SVI) | DHCP pool | Purpose |
|---|---|---|---|---|---|
| 10 | HOME_USERS | 192.168.10.0/24 | 192.168.10.1 | .100–.200 | Phones, laptops, desktop, trusted Wi-Fi |
| 20 | SMART_IOT | 192.168.20.0/24 | 192.168.20.1 | .100–.250 | Smart appliances and sensors |
| 30 | HOME_SECURITY | 192.168.30.0/24 | 192.168.30.1 | .100–.150 | Cameras, door lock, siren, safety sensors |
| 40 | SERVERS | 192.168.40.0/24 | 192.168.40.1 | static | CloudGuard + IoT registration |
| 50 | GUEST_WIFI | 192.168.50.0/24 | 192.168.50.1 | .100–.200 | Guest clients, isolated |
| 99 | MANAGEMENT | 192.168.99.0/24 | 192.168.99.1 | static | Admin PC and management |

**Infrastructure links**

| Link | Network |
|---|---|
| INTERNET Ethernet6 ↔ ISP-RTR GigabitEthernet0/0 | 198.51.100.0/30 |
| ISP-RTR GigabitEthernet0/1 ↔ HOME-RTR GigabitEthernet0/0 | 192.0.2.0/30 |
| ISP-RTR GigabitEthernet0/2 ↔ ATTACKER-PC FastEthernet0 | 203.0.113.0/24 |
| HOME-RTR GigabitEthernet0/1 ↔ CORE-SW GigabitEthernet0/1 | 10.0.0.0/30 |
| CORE-SW GigabitEthernet0/2 ↔ SW-IOT-1 GigabitEthernet0/1 | 802.1Q trunk |
| SW-IOT-1 GigabitEthernet0/2 ↔ SW-IOT-2 GigabitEthernet0/1 | 802.1Q trunk |

**Static addresses**

| Device | Address |
|---|---|
| HOME-RTR WAN / LAN | 192.0.2.2/30 / 10.0.0.1/30 |
| ISP-RTR WAN / home / attacker | 198.51.100.1/30 / 192.0.2.1/30 / 203.0.113.1/24 |
| CORE-SW SVIs | 192.168.10.1, .20.1, .30.1, .40.1, .50.1, .99.1 |
| CLOUDGUARD-SRV | 192.168.40.10/24, GW .1, DNS .10 |
| IOT-REG-SRV | 192.168.40.11/24, GW .1, DNS .10 |
| ADMIN-PC | 192.168.99.10/24, GW .1, DNS .10 |
| AP-TRUSTED / AP-GUEST | 192.168.10.2 / 192.168.50.2 |
| ATTACKER-PC | 203.0.113.66/24, GW 203.0.113.1 |

DHCP is served by `CORE-SW`. Static addresses are excluded from the pools.
The IoT gateway function is the `CORE-SW` SVI for VLAN 20 (`192.168.20.1`);
the IoT registration service is `192.168.40.11`.

`CORE-SW` and `HOME-RTR` also have `logging host 192.168.40.10`, `logging trap
informational`, `snmp-server community cloudguard RO` and
`snmp-server host 192.168.40.10 version 2c cloudguard`. Enable syslog/SNMP on the
server to receive them; PT does not run a real collector.

---

## 6. ACL policy

All ACLs are extended and applied inbound on the core SVIs, except `WAN_IN`
(HOME-RTR WAN) and the NAT ACL.

| ACL | Applied to | Permits | Denies |
|---|---|---|---|
| `USERS_IN` | VLAN 10 in | DNS to 40.10; CloudGuard 40.10:443/8080; IoT server 40.11:80/1883/8883; other traffic | VLAN 20, 30, 99 |
| `IOT_IN` | VLAN 20 in | IoT server 40.11:80/443/1883/8883; DNS 40.10/40.11; internet | VLAN 10, 30, 40, 50, 99 |
| `SECURITY_IN` | VLAN 30 in | CloudGuard 40.10:443/8080; IoT server 40.11:80/443/1883; DNS; internet | VLAN 10, 20, 40, 50, 99 |
| `GUEST_IN` | VLAN 50 in | DHCP (67), DNS to 40.10, internet | All RFC1918 home networks, 10.0.0.0/30 |
| `MGMT_IN` | VLAN 99 in | Admin 192.168.99.10 to any | Everything else |
| `WAN_IN` | HOME-RTR GE0/0 in | SSH from 203.0.113.0/24 to 192.0.2.2; return/other internet traffic | Attacker → private networks; any → private networks |
| ACL 1 | NAT inside | 192.168.0.0/16 | — |

Key intent:

- Users cannot reach IoT or security devices directly; they use the IoT server
  and the CloudGuard dashboard.
- IoT devices cannot reach users, management, guests, or other servers; only the
  IoT registration server and the internet.
- Security devices can reach the CloudGuard server and the IoT server, but not
  user, IoT, guest, management, or other server networks.
- Guests are isolated from every private network and can only use DHCP, DNS and
  the internet.
- The external attacker can reach the home WAN address (SSH is the only enabled
  management service); all private networks are blocked at the WAN interface.
- Management is restricted to the admin PC.

The full line-by-line policies are in [`configs/CORE-SW.cfg`](configs/CORE-SW.cfg)
and [`configs/HOME-RTR.cfg`](configs/HOME-RTR.cfg).

---

## 7. IoT registration and automation

Every IoT endpoint has its `IOE_CLIENT` set to:

- Server: `192.168.40.11`
- Username: `admin`
- Password: `CloudGuard@123`

The generator also pre-populates `IOT-REG-SRV` (`Services → IoT`) with:

- `REGISTRATION_SEVER` **On** (enabled)
- `IOE_USER_MANAGER` user `admin` / `CloudGuard@123` listing all 35 devices
- Four automation rules (JSON saved in the file). Device serials are
  regenerated each build, so these rules reference the serials written by the
  current `.pkt`.

**Still required in PT GUI:** open `IOT-REG-SRV` → **Services** → **IoT** and
confirm the service is on and devices appear. If any device shows as
unregistered, open it → **Config** → **IoT** and click **Register** (or re-save
credentials), then verify on the server.

### Automation scenarios

The following rules are authored into the file by `build_lab.py` (condition →
actions):

| Rule name | Trigger | Actions |
|---|---|---|
| `Leak alarm` | `Leak-Kitchen` Water Level Monitor `Level > 0.5` | Siren `On=1`, Light-Living `On=1` |
| `Smoke alarm` | `Smoke-Kitchen` Smoke Detector `Level > 0.4` | Siren `On=1`, Door `On=1`, Window-Master `On=1`, Light-Living `On=1` |
| `Motion light` | `Motion-Living` `On == 1` | Light-Living `On=1` |
| `Soil irrigation` | `Soil-Garden` Water Level Monitor `Level < 20` | Lawn Sprinkler `Status=1` |

These are PT IoT rules (not CloudGuard rules). **Additional scenarios from §8**
(e.g. night-motion lighting beyond the Living room, gas alarm, high temperature
→ AC, “smart home mode”) are **not** embedded automatically because their device
state names and exact thresholds vary by model; build them in the PT IoT GUI
using the same pattern.

The real CloudGuard detection rules (R1–R8) run only in the CloudGuard backend
on real events; see §8 and §13.

---

## 8. CloudGuard detection rules

These are the actual rules implemented in
`src/lib/risk/rule-implementations.ts`. They are preserved verbatim in intent;
no extra rules are invented.

| Rule | Name | Condition | Severity |
|---|---|---|---|
| R1 | Excessive MQTT Messages | More than 100 MQTT messages from one client in 60 s | Medium |
| R2 | Repeated Failed Authentication | 5 failed authentication attempts from one client in 5 min | Medium |
| R3 | Unauthorized Command | Command rejected by the authorization service | High |
| R4 | Abnormal Payload Size | Incoming payload larger than 4096 bytes | High |
| R5 | Abnormal Connection Frequency | More than 10 connection attempts from one client in 60 s | High |
| R6 | Unauthorized Topic Access | MQTT topic access denied by the authorization service | High |
| R7 | Schema Violation | Event violates its expected schema | Medium |
| R8 | Client Identity Mismatch | Claimed client ID ≠ authenticated client ID | High |

Packet Tracer can produce the traffic patterns for R2, R4 and R5 (failed logins,
large pings / payloads, repeated connections) but cannot run the TypeScript
engine. Use the procedures in §9 and forward equivalent events to the real
backend when integrating.

---

## 9. Cybersecurity test scenarios

All tests are safe, controlled simulations. "Blocked" means the packet is
dropped by an ACL or has no route; "auth fail" means the packet reaches the
service but authentication fails.

| ID | Attacker | Target | Path | Protocol | Expected result | Security control | CloudGuard rule | Severity |
|---|---|---|---|---|---|---|---|---|
| T1 | ATTACKER-PC 203.0.113.66 | Smart device 192.168.20.100 | Attacker → ISP → HOME → CORE → SW-IOT | TCP/80, 1883 | Blocked at HOME WAN ACL; no route/NAT to private subnet | `WAN_IN`, NAT | R2/R5 if attempts repeat | High |
| T2 | ATTACKER-PC | CCTV 192.168.30.50 | Same path | TCP/80, 554 | Blocked at HOME WAN ACL | `WAN_IN`, `SECURITY_IN` | R2/R5 | Critical |
| T3 | ATTACKER-PC | IoT gateway / IoT server 192.168.20.1 / 192.168.40.11 | Same path | TCP/22, 80 | Blocked at HOME WAN ACL | `WAN_IN` | R2/R5 | High |
| T4 | ATTACKER-PC | HOME-RTR 192.0.2.2:22 | Attacker → ISP → HOME | SSH | Connection allowed, 5 failed logins in 5 min; account locked/alerted | `WAN_IN` permit, local auth | **R2** | Medium |
| T5 | ATTACKER-PC | HOME-RTR 192.0.2.2 | Attacker → ISP → HOME | TCP scan | More than 10 connections in 60 s; rate-limit/alert | `WAN_IN`, PT simulation | **R5** | High |
| T6 | Compromised Camera 192.168.30.50 | ADMIN-PC 192.168.99.10:22 | Camera → CORE → ADMIN | SSH | Blocked by security ACL | `SECURITY_IN`, `MGMT_IN` | R5/R6 | High |
| T7 | GUEST-LAPTOP 192.168.50.100 | User PC 192.168.10.100 | Guest → CORE → user | ICMP/80 | Blocked by guest ACL; guest isolation verified | `GUEST_IN` | — (network control) | Medium |
| T8 | Compromised IoT 192.168.20.100 | Security device 192.168.30.50 / mgmt 192.168.99.10 | IoT → CORE | TCP/22, 80 | Blocked by IoT ACL | `IOT_IN` | R5/R6 | Critical |
| T9 | ATTACKER-PC | CLOUDGUARD-SRV 192.168.40.10:443/8080 | Attacker → ISP → HOME | TCP/443, 8080 | Blocked; no NAT/route to server VLAN | `WAN_IN`, no static NAT | R2/R5 | Critical |

**How to run in Packet Tracer**

1. Use Simulation Mode, or the PC command prompt (`ping`, `telnet`, `ssh` where
   available in your PT version).
2. For R2, generate 5 failed SSH logins to `192.0.2.2` within 5 minutes.
3. For R4, send a payload larger than 4096 bytes (e.g. a large ping or an IoT
   message if the PT version supports it).
4. For R5, generate more than 10 connection attempts within 60 seconds.
5. Record the event in the CloudGuard UI/API or the external collector; PT
   itself does not evaluate R1–R8.

Packet Tracer cannot reproduce every attack (e.g. real MQTT topic ACLs, schema
violations, client-identity mismatch). Those are tested against the real
CloudGuard backend, not by PT.

---

## 10. Validation report

### 10.1 Offline checks (executed)

| Check | Command | Result |
|---|---|---|
| Container info | `pkt info CloudGuard-SmartHome.pkt` | `PACKETTRACER5`, Twofish, XML 1,885,531 bytes |
| Structural audit | `pkt audit CloudGuard-SmartHome.pkt` | **PASSED** — 0 failures, 0 warnings |
| Typed parse | `open_lab(...)` | **52 devices**, **49 links**, version `9.0.1.0858` |
| Custom validator | `python validate_lab.py` | **PASSED** — 0 errors, 0 warnings |
| Port binding | validator | all 49 links use ports that exist on the model |
| Unique names / IDs / MACs | validator | no duplicates |
| Config presence | validator | VLANs, SVIs, DHCP, ACLs, NAT, SSH lines present |
| Static / DHCP addressing | validator | all expected static IPs and DHCP clients correct |
| WPA2 settings | validator | both APs and four wireless clients have WPA2-PSK (AUTH/ENC 4), SSID, key |
| IoT registration | validator | registration service on, 35 unique serials, 35 server-listed devices, 4 rules |
| Canvas layout | validator | 8 room outlines and 10 canvas notes present |
| Container round-trip | validator | byte-exact (`encode_bytes(decode(file)) == file`) |

### 10.2 Expected vs actual

| Test | Expected | Offline result | In Packet Tracer |
|---|---|---|---|
| All 35 IoT devices connected | 35 links to access switches | 35 links present, ports valid | Confirm link lights green |
| DHCP on IoT VLANs | IoT devices get 192.168.20/30.x | DHCP pools + clients configured | Run `ipconfig` on a device |
| Inter-VLAN routing | User → server works; guest → user blocked | ACL/SVI/routes present | Ping / Simulation Mode |
| Guest isolation | Guest cannot reach 192.168.0.0/16 | `GUEST_IN` denies RFC1918 | Ping guest → user (should fail) |
| SSH management | Admin SSH to CORE/HOME | SSH config present; RSA keys still runtime | Generate keys, then SSH |
| Server policy | Only permitted client flows reach servers | Client ACLs permit/deny | Simulation Mode |
| Attacker restriction | Attacker cannot reach private networks | `WAN_IN` denies RFC1918 | Ping attacker → 192.168.40.10 (fail) |
| IoT registration | Devices listed and registerable | service+user+35 devices+4 rules embedded | Open IoT service, confirm/refresh registration |
| Smart automation | 4 embedded rules execute | 4 rule JSONs present, serials match | Trigger conditions in PT GUI |
| Wireless | Trusted/guest WPA2, clients associated | SSIDs/WPA2/profiles embedded | Click Connect if not auto-associated |

**Bottom line:** structure, config intent, WPA2 profiles, IoT server database and
4 automation rules are present offline. GUI behaviour, live forwarding, key
generation and wireless runtime association still need PT confirmation.

---

## 11. Open and verify in Packet Tracer

1. Open `CloudGuard-SmartHome.pkt` in Packet Tracer 5.3.3 – 9.0.1.
2. Wait for all devices to finish booting.
3. On `CORE-SW`, check:
   - `show ip interface brief`
   - `show vlan brief`
   - `show ip dhcp binding`
4. On `HOME-RTR`, check `show ip nat translations` after a user ping.
5. Generate RSA keys (required for SSH; PT stores keys as runtime state, not
   running-config). The generated file already has `ip domain-name
   cloudguard.local`:
   ```
   CORE-SW> enable
   CORE-SW# configure terminal
   CORE-SW(config)# crypto key generate rsa general-keys modulus 1024
   HOME-RTR> enable
   HOME-RTR# configure terminal
   HOME-RTR(config)# crypto key generate rsa general-keys modulus 1024
   ```
   If your PT version rejects `general-keys`, use `crypto key generate rsa`
   and enter `1024`. Test with `ssh -l admin 192.168.99.1` from `ADMIN-PC`.
6. Open `IOT-REG-SRV` → **Services** → **IoT**. Confirm the service is **On**,
   user `admin`/`CloudGuard@123` exists, all 35 devices are listed, and the 4
   rules from §7 are visible. If a device is unregistered, re-register it from
   the device's **Config** → **IoT** panel.
7. Check wireless: `AP-TRUSTED`/`AP-GUEST` have WPA2-PSK and the
   phone/tablet/guest laptop have matching profiles and are near their APs. If
   a client is not associated, open its Wireless GUI and click **Connect**.
8. (Optional) Add any extra automation rules you want beyond §7.
9. Run the tests in §9 and record the results.

**Remaining manual steps:** RSA keys are runtime state (not embedded). IoT
service/rules and WPA2 profiles are embedded, but PT can still require a
confirm/reconnect click depending on version and boot state.

---

## 12. Known Packet Tracer limitations

1. **No real CloudGuard engine.** The `CLOUDGUARD-SRV` is a Server-PT
   placeholder. Packet Tracer cannot run the TypeScript detection engine.
2. **No real packet export.** PT Simulation Mode is visual; it does not provide
   a production PCAP/NetFlow feed. The external integration in §13 is
   architectural, not a live tap.
3. **IoT automation in PT is basic.** Four rules are embedded (leak, smoke,
   motion, soil). Other scenarios listed in §8 require manual rules in the GUI
   because their device states vary by PT model.
4. **IoT service state.** The `IOT-REG-SRV` service, user list and rule JSON are
   embedded; the service still runs in PT’s GUI/runtime context, so confirm it is
   on and devices registered after opening.
5. **Wireless runtime association.** SSIDs, WPA2-PSK, WEP profiles and client
   profiles are embedded. PT may still require clicking **Connect** once, and
   placement matters for coverage.
6. **RSA keys are runtime.** `ip domain-name` is present, but RSA keys are
   generated in the PT session; the generator cannot reliably persist key pairs.
7. **Device substitutions.** PT lacks smart TVs, refrigerators, washing
   machines, coffee makers, doorbells, glass-break sensors, water valves, robot
   vacuums and pet feeders. Closest working models are used and documented in
   §4.1.
8. **Single SSID per AccessPoint-PT.** Two APs are used (trusted and guest)
   instead of one multi-SSID AP.
9. **Home Gateway not used.** The prompt allows a Cisco router/switch/AP
   architecture when the Home Gateway cannot do VLAN tagging/multiple SSIDs;
   that alternative is used.
10. **ACLs are stateless.** Return traffic must be permitted explicitly; the
    policies here are written with that in mind, but verify on your PT version.
11. **Port security / sticky MAC behaviour** can differ between PT versions;
    check the access ports after boot.
12. **The file was not opened in PT in the build environment.** Treat the
    offline validation as structural, not as a GUI smoke test.
13. **`INTERNET` is a Cloud-PT symbol.** There is no real upstream beyond
    `ISP-RTR`; internet-bound traffic from the home exits NAT but dies at the
    cloud. Add a real external network if end-to-end internet testing is needed.
14. **Syslog/SNMP are configured, not delivered.** The server must run the
    collector services; PT has no real telemetry pipeline.

---

## 13. External CloudGuard integration

```mermaid
flowchart LR
  subgraph PT[Packet Tracer simulation]
    IOT[35 IoT endpoints] --> SW[SW-IOT-1/2]
    SW --> CORE[CORE-SW]
    CORE --> SRV[CLOUDGUARD-SRV placeholder]
    CORE --> IOTSRV[IOT-REG-SRV]
    CORE --> ADMIN[ADMIN-PC]
  end
  subgraph REAL[Real CloudGuard host]
    COL[Collector / API] --> NORM[Event Normalizer]
    NORM --> RULES[Detection Rules R1–R8]
    RULES --> RISK[Risk Scoring]
    RISK --> ALERT[Alerts / Dashboard]
  end
  SRV -. "conceptual event feed" .-> COL
  ADMIN -. "manual / API test events" .-> COL
```

**What is real:** the topology, room layout, VLANs, addressing, ACLs, DHCP, NAT,
SSH config, WPA2 profiles, IoT server database, 4 PT automation rules and the 35
IoT endpoints.

**What is not real:** PT does not run the CloudGuard backend, does not export
production packets, and does not persist RSA key runtime state. The integration
point is a design boundary:

- Put the real backend on a Raspberry Pi / Linux host on the `SERVERS` VLAN (or
  a mirrored switch port) in a physical lab.
- Feed it events from a real MQTT broker, syslog, or the CloudGuard API.
- In PT-only mode, use the admin PC to inject equivalent events into the
  CloudGuard API for rule testing.
- The `CLOUDGUARD-SRV` in the `.pkt` represents the backend's network position,
  not its runtime.

This keeps the distinction between simulated monitoring and real packet capture
explicit, as required.

---

## 14. Rebuild

Requirements: Python 3.11+, `pkt-core==0.2.2`.

```powershell
cd packet-tracer
python -m venv .venv
.\.venv\Scripts\pip install -r requirements.txt
.\.venv\Scripts\python build_lab.py
.\.venv\Scripts\python validate_lab.py
```

Optional structural audit (if the `pkt` CLI is installed):

```powershell
pkt audit CloudGuard-SmartHome.pkt
```

`build_lab.py` writes the `.pkt` and the five `configs/*.cfg` files.
`validate_lab.py` exits non-zero on any structural error.

---

## 15. Security notes

- The lab uses a shared password (`CloudGuard@123`) for reproducibility. Change
  it before using the lab outside an isolated environment.
- The attacker PC is intentionally outside the home zones; do not bridge this
  lab to a production network.
- The ACLs are stateless; review return traffic and adjust for your PT version.
- The CloudGuard rules are detection logic, not prevention. The ACLs are the
  prevention layer in this lab.
