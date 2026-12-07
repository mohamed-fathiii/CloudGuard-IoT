#!/usr/bin/env python3
"""Build the CloudGuard IoT Smart Home Packet Tracer lab (.pkt).

Requires: pip install -r requirements.txt  (pkt-core==0.2.2)

The script creates devices, room-based coordinates, copper cabling, Cisco IOS
running-configs, VLANs, DHCP, ACLs, static IPs, WPA2 Wi-Fi profiles, the IoT
registration-server database and four PT automation rules, then exports a real
.pkt that Packet Tracer 5.3.3 - 9.0.1 can open. It does NOT run Packet Tracer.

Honest scope: Packet Tracer cannot execute the CloudGuard TypeScript engine and
cannot export real packets. Those parts are documented in README.md.
"""

from __future__ import annotations

import json
import uuid
import xml.etree.ElementTree as ET
from pathlib import Path

from pkt_core import Lab

HERE = Path(__file__).resolve().parent
OUT = HERE / "CloudGuard-SmartHome.pkt"

# --------------------------------------------------------------------------- #
# Addressing plan
# --------------------------------------------------------------------------- #
VLAN_GW = {
    10: "192.168.10.1",
    20: "192.168.20.1",
    30: "192.168.30.1",
    40: "192.168.40.1",
    50: "192.168.50.1",
    99: "192.168.99.1",
}
VLAN_NAME = {
    10: "HOME_USERS",
    20: "SMART_IOT",
    30: "HOME_SECURITY",
    40: "SERVERS",
    50: "GUEST_WIFI",
    99: "MANAGEMENT",
}
DNS = "192.168.40.10"
CLOUDGUARD_IP = "192.168.40.10"
IOT_SERVER_IP = "192.168.40.11"

# --------------------------------------------------------------------------- #
# IoT inventory: (room, name, PT model, VLAN, note on the real-world mapping)
# 35 endpoints. Names are unique and room-prefixed on purpose.
# --------------------------------------------------------------------------- #
IOT = [
    # Living Room
    ("Living",  "TV-Living",        "Appliance(0)",       20, "Smart TV proxy (PT has no TV with a NIC)"),
    ("Living",  "Light-Living",     "Light",              20, "Smart light"),
    ("Living",  "Fan-Living",       "Fan",                20, "Smart ceiling fan"),
    ("Living",  "AC-Living",        "Air Conditioner",    20, "Smart AC"),
    ("Living",  "Speaker-Living",   "Home Speaker",       20, "Smart speaker"),
    ("Living",  "Motion-Living",    "Motion Detector",    30, "Motion sensor"),
    ("Living",  "Temp-Living",      "Temperature Monitor",20, "Temperature sensor"),
    # Kitchen
    ("Kitchen", "Fridge-Kitchen",   "Appliance(0)",       20, "Smart refrigerator proxy"),
    ("Kitchen", "Washer-Kitchen",   "Appliance(0)",       20, "Smart washing machine proxy"),
    ("Kitchen", "Coffee-Kitchen",   "Appliance(0)",       20, "Smart coffee maker proxy"),
    ("Kitchen", "Smoke-Kitchen",    "Smoke Detector",     30, "Smoke detector"),
    ("Kitchen", "Gas-Kitchen",      "CO Detector",        30, "Gas / CO detector"),
    ("Kitchen", "Temp-Kitchen",     "Temperature Monitor",20, "Temperature sensor"),
    ("Kitchen", "Humidity-Kitchen", "Humidity Monitor",   20, "Humidity sensor"),
    ("Kitchen", "Leak-Kitchen",     "Water Level Monitor",30, "Water leak detector"),
    # Master bedroom
    ("Master",  "Light-Master",     "Light",              20, "Smart light"),
    ("Master",  "AC-Master",        "Air Conditioner",    20, "Smart AC"),
    ("Master",  "Motion-Master",    "Motion Detector",    30, "Motion sensor"),
    ("Master",  "Window-Master",    "Window",             20, "Smart curtains / window actuator"),
    ("Master",  "Temp-Master",      "Temperature Monitor",20, "Temperature sensor"),
    # Secondary bedroom
    ("Secondary", "Light-Secondary", "Smart LED",         20, "Smart light"),
    ("Secondary", "AC-Secondary",    "Air Conditioner",   20, "Smart AC"),
    ("Secondary", "Window-Secondary","Window",            20, "Smart curtains / window actuator"),
    # Bathroom
    ("Bathroom", "Leak-Bath",       "Water Level Monitor",30, "Water leak detector"),
    ("Bathroom", "Humidity-Bath",   "Humidity Monitor",   20, "Humidity sensor"),
    ("Bathroom", "Light-Bath",      "Light",              20, "Smart light"),
    # Garage
    ("Garage",  "GarageDoor-Garage","Garage Door",        30, "Garage door actuator"),
    ("Garage",  "Motion-Garage",    "Motion Detector",    30, "Motion sensor"),
    ("Garage",  "Siren-Garage",     "Siren",              30, "Alarm siren"),
    # Main entrance
    ("Entrance","Camera-Entrance",  "Webcam",             30, "CCTV camera"),
    ("Entrance","DoorLock-Entrance","Door",               30, "Smart door lock"),
    ("Entrance","Doorbell-Entrance","RFID Reader",        30, "Doorbell / access reader proxy"),
    # Garden / outdoor
    ("Garden",  "Irrigation-Garden","Lawn Sprinkler",     20, "Smart irrigation"),
    ("Garden",  "Soil-Garden",      "Water Level Monitor",20, "Soil moisture probe proxy"),
    ("Garden",  "Temp-Garden",      "Temperature Monitor",20, "Outdoor temperature sensor"),
]

# First 20 IoT devices land on SW-IoT-1, the rest on SW-IoT-2.
SW1_COUNT = 20

# WPA2-PSK credentials. AUTHEN_TYPE/ENCRYPT_TYPE/ENCRYPTION=4 is the value PT
# writes for WPA2-PSK; the key lives in WEP_PROCESS/KEY (also WEP_KEY in a
# client profile).
WIFI = {
    "CloudGuard-Home": "CloudGuard@123",
    "CloudGuard-Guest": "Guest@123",
}

# Room boxes: top-left, bottom-right, devices per row, pitch, outline colour and
# canvas label. Coordinates are PT workspace units (1 unit ~= 1 px at 100 %).
ROOM_BOX = {
    "Living":    (80, 80, 540, 340, 4, 120, 110, "#2E7D32", "LIVING ROOM\nVLAN 20/30"),
    "Kitchen":   (580, 80, 1040, 340, 4, 120, 110, "#EF6C00", "KITCHEN\nVLAN 20/30"),
    "Master":    (1080, 80, 1480, 340, 3, 120, 110, "#1565C0", "MASTER BEDROOM\nVLAN 20/30"),
    "Secondary": (1520, 80, 1860, 300, 3, 120, 110, "#6A1B9A", "SECONDARY BEDROOM\nVLAN 20/30"),
    "Bathroom":  (80, 380, 460, 620, 3, 120, 110, "#00838F", "BATHROOM\nVLAN 20/30"),
    "Garage":    (500, 380, 840, 620, 3, 120, 110, "#8D6E63", "GARAGE\nVLAN 20/30"),
    "Entrance":  (880, 380, 1220, 620, 3, 120, 110, "#C62828", "ENTRANCE / SECURITY\nVLAN 30"),
    "Garden":    (1260, 380, 1600, 620, 3, 120, 110, "#33691E", "GARDEN\nVLAN 20"),
}

# IoT type names shown in the PT registration-server device list.
IOT_TYPE = {
    "Appliance(0)": "Appliance",
    "Light": "Light",
    "Smart LED": "Light",
    "Fan": "Ceiling Fan",
    "Air Conditioner": "Air Conditioner",
    "Home Speaker": "Home Speaker",
    "Motion Detector": "Motion Detector",
    "Temperature Monitor": "Temperature Monitor",
    "Smoke Detector": "Smoke Detector",
    "CO Detector": "CO Detector",
    "Humidity Monitor": "Humidity Monitor",
    "Water Level Monitor": "Water Level Monitor",
    "Window": "Window",
    "Garage Door": "Garage Door",
    "Siren": "Siren",
    "Webcam": "Webcam",
    "Door": "Door",
    "RFID Reader": "RFID Reader",
    "Lawn Sprinkler": "Lawn Sprinkler",
}

# --------------------------------------------------------------------------- #
# Small XML helpers (pkt-core exposes the device element by save-ref-id)
# --------------------------------------------------------------------------- #
def _dev(sid: str) -> ET.Element:
    return lab._els[sid]


def _first_port(sid: str) -> ET.Element:
    port = _dev(sid).find(".//PORT")
    if port is None:
        raise RuntimeError(f"{sid}: device has no port to address")
    return port


def set_ip(sid: str, ip: str | None, mask: str | None,
           gw: str | None, *, dns: str | None = None) -> None:
    """Set the first NIC. ip=None means DHCP."""
    port = _first_port(sid)
    dhcp = ip is None
    for tag, val in (
        ("IP", ip),
        ("SUBNET", mask),
        ("PORT_GATEWAY", gw),
        ("PORT_DHCP_ENABLE", "true" if dhcp else "false"),
    ):
        e = port.find(tag)
        if e is None:
            e = ET.SubElement(port, tag)
        e.text = val
    if dns:
        e = port.find("PORT_DNS")
        if e is None:
            e = ET.SubElement(port, "PORT_DNS")
        e.text = dns
    eng = _dev(sid).find("ENGINE")
    if eng is not None:
        g = eng.find("GATEWAY")
        if g is None:
            g = ET.SubElement(eng, "GATEWAY")
        g.text = None if dhcp else gw


def set_ioe(sid: str, server: str = IOT_SERVER_IP,
            user: str = "admin", password: str = "CloudGuard@123") -> None:
    """Point an IoT device at the (placeholder) IoT registration server."""
    ioe = _dev(sid).find("ENGINE/IOE_CLIENT")
    if ioe is None:
        return
    for tag, val in (
        ("CLIENT_MODE", "REMOTE_SERVER"),
        ("SERVER_ADDRESS", server),
        ("USERNAME", user),
        ("PASSWORD", password),
    ):
        e = ioe.find(tag)
        if e is None:
            e = ET.SubElement(ioe, tag)
        e.text = val


def set_wpa2(sid: str, ssid: str, key: str) -> None:
    """Write WPA2-PSK into the AP or client wireless blocks."""
    for common in _dev(sid).iter("WIRELESS_COMMON"):
        for tag, val in (("SSID", ssid), ("AUTHEN_TYPE", "4"),
                         ("ENCRYPT_TYPE", "4")):
            e = common.find(tag)
            if e is None:
                e = ET.SubElement(common, tag)
            e.text = val
        wep = common.find("WEP_PROCESS")
        if wep is None:
            wep = ET.Element("WEP_PROCESS")
            # PT writes WEP_PROCESS before STANDARD_CHANNEL5G.
            anchor = common.find("STANDARD_CHANNEL5G")
            idx = list(common).index(anchor) if anchor is not None else len(common)
            common.insert(idx, wep)
        for tag, val in (("KEY", key), ("USERID", None), ("PASSWORD", None),
                         ("ENCRYPTION", "4")):
            e = wep.find(tag)
            if e is None:
                e = ET.SubElement(wep, tag)
            e.text = val
    for prof in _dev(sid).iter("WIRELESS_PROFILE"):
        for tag, val in (("SSID", ssid), ("AUTHEN_TYPE", "4"),
                         ("ENCRYPT_TYPE", "4"), ("WEP_KEY", key),
                         ("DHCP_ENABLED", "1"), ("IP_ADDRESS", None),
                         ("SUBNET_MASK", None), ("DEFAULT_GATEWAY", None)):
            e = prof.find(tag)
            if e is None:
                e = ET.SubElement(prof, tag)
            e.text = val


def set_serial(sid: str, idx: int) -> None:
    """Give every cloned IoT template a unique registration serial."""
    eng = _dev(sid).find("ENGINE")
    if eng is None:
        return
    e = eng.find("SERIALNUMBER")
    if e is None:
        e = ET.SubElement(eng, "SERIALNUMBER")
    e.text = f"PTT0810{idx:04X}"


def _shape_id() -> str:
    return "{%s}" % uuid.uuid4()


_mem = 2_400_000_000_000


def _mem_addr() -> str:
    global _mem
    _mem += 1
    return str(_mem)


def add_room_shapes() -> None:
    """Draw room outlines and labels on the logical canvas."""
    rects = lab.base.find("RECTANGLES")
    notes = lab.base.find("PHYSICALWORKSPACE/NOTES")
    if rects is None or notes is None:
        return
    for x0, y0, x1, y1, *_rest in ROOM_BOX.values():
        color, label = _rest[-2], _rest[-1]
        r = ET.SubElement(rects, "RECTANGLE", {"uuid": _shape_id()})
        for tag, val in (("TopLeftX", x0), ("TopLeftY", y0),
                         ("BottomRightX", x1), ("BottomRightY", y1)):
            ET.SubElement(r, tag).text = str(val)
        rgb = tuple(int(color[i:i + 2], 16) for i in (1, 3, 5))
        c = ET.SubElement(r, "Color")
        for tag, val in zip(("Red", "Green", "Blue"), rgb):
            ET.SubElement(c, tag).text = str(val)
        ET.SubElement(r, "Filled", {"OUTLINED": "true",
                                    "OUTLINECOLOR": color}).text = "0"
        ET.SubElement(r, "RECTCLUSTERID").text = "1-1"
        ET.SubElement(r, "MEM_ADDR").text = _mem_addr()
        add_note(x0 + 10, y0 + 8, label)
    add_note(80, 20, "CloudGuard Smart Home\nRoom-based IoT security lab")
    add_note(80, 650, "VLAN 10 users | 20 IoT | 30 security | 40 servers | "
                      "50 guest | 99 management")


def add_note(x: int, y: int, text: str) -> None:
    notes = lab.base.find("PHYSICALWORKSPACE/NOTES")
    if notes is None:
        return
    n = ET.SubElement(notes, "NOTE", {"uuid": _shape_id()})
    ET.SubElement(n, "X").text = str(x)
    ET.SubElement(n, "Y").text = str(y)
    ET.SubElement(n, "Z").text = "0.21"
    ET.SubElement(n, "TEXT", {"translate": "true"}).text = text
    ET.SubElement(n, "NOTECLUSTERID")
    ET.SubElement(n, "MEM_ADDR").text = _mem_addr()


# --------------------------------------------------------------------------- #
# Build
# --------------------------------------------------------------------------- #
lab = Lab()

# --- Core / edge infrastructure ------------------------------------------- #
core = lab.add_device("3560-24PS", "CORE-SW", 1300, 900)
home = lab.add_device("2911", "HOME-RTR", 1100, 900)
isp = lab.add_device("2911", "ISP-RTR", 900, 900)
cloud = lab.add_device("Cloud-PT", "INTERNET", 700, 900)
attacker = lab.add_device("PC-PT", "ATTACKER-PC", 500, 1080)

sw1 = lab.add_device("2960-24TT", "SW-IOT-1", 1100, 760)
sw2 = lab.add_device("2960-24TT", "SW-IOT-2", 1300, 760)

ap_trusted = lab.add_device("AccessPoint-PT", "AP-TRUSTED", 600, 700)
ap_guest = lab.add_device("AccessPoint-PT", "AP-GUEST", 1500, 700)

cg_server = lab.add_device("Server-PT", "CLOUDGUARD-SRV", 1500, 1060)
iot_server = lab.add_device("Server-PT", "IOT-REG-SRV", 1300, 1060)

admin_pc = lab.add_device("PC-PT", "ADMIN-PC", 1700, 900)
desktop = lab.add_device("PC-PT", "DESKTOP-USER", 1700, 1060)
laptop = lab.add_device("Laptop-PT", "LAPTOP-USER", 1900, 1060)
guest_laptop = lab.add_device("Laptop-PT", "GUEST-LAPTOP", 1580, 700)
phone = lab.add_device("SMARTPHONE-PT", "SMARTPHONE-USER", 680, 700)
tablet = lab.add_device("TabletPC-PT", "TABLET-USER", 760, 700)

# --- IoT endpoints, room by room ------------------------------------------ #
_room_i: dict[str, int] = {}
iot_sids: list[tuple[str, str, int]] = []  # (sid, name, vlan)

for idx, (room, name, model, vlan, _note) in enumerate(IOT):
    i = _room_i.get(room, 0)
    _room_i[room] = i + 1
    x0, y0, _x1, _y1, per_row, dx, dy, _color, _label = ROOM_BOX[room]
    x = x0 + 40 + (i % per_row) * dx
    y = y0 + 70 + (i // per_row) * dy
    sid = lab.add_device(model, name, x, y)
    set_serial(sid, idx)                   # unique IoT registration serial
    set_ip(sid, None, None, None)          # DHCP from the core
    set_ioe(sid)
    iot_sids.append((sid, name, vlan))

# --- Addressing ------------------------------------------------------------ #
# Infrastructure: routers/switches get their IPs from RUNNINGCONFIG, not from
# the end-device NIC fields (the first port on a switch is not the uplink).
set_ip(attacker, "203.0.113.66", "255.255.255.0", "203.0.113.1", dns=DNS)
set_ip(cg_server, CLOUDGUARD_IP, "255.255.255.0", VLAN_GW[40], dns=DNS)
set_ip(iot_server, IOT_SERVER_IP, "255.255.255.0", VLAN_GW[40], dns=DNS)
set_ip(admin_pc, "192.168.99.10", "255.255.255.0", VLAN_GW[99], dns=DNS)
set_ip(ap_trusted, "192.168.10.2", "255.255.255.0", VLAN_GW[10], dns=DNS)
set_ip(ap_guest, "192.168.50.2", "255.255.255.0", VLAN_GW[50], dns=DNS)

# User devices: DHCP.
for sid in (desktop, laptop, guest_laptop, phone, tablet):
    set_ip(sid, None, None, None)

# The harvested Server-PT template ships default DHCP pools / FTP / AAA / RADIUS
# entries. They are unused here and would collide between the two servers, so
# strip them (the IoE/HTTP services are enabled in the PT GUI, see README).
def scrub_server_services(sid: str) -> None:
    eng = _dev(sid).find("ENGINE")
    if eng is None:
        return
    for parent in list(eng.iter()):
        for child in list(parent):
            if child.tag == "POOL" and parent.tag == "POOLS":
                parent.remove(child)
            elif child.tag == "CLIENT" and child.find("HOST_IP") is not None:
                parent.remove(child)
            elif child.tag == "ACCOUNT" and parent.tag == "USER_ACCOUNT_MNGR":
                parent.remove(child)
            elif child.tag == "USER" and parent.tag == "USERS":
                parent.remove(child)


for _sid in (cg_server, iot_server):
    scrub_server_services(_sid)

# WPA2-PSK Wi-Fi. The phone/tablet sit within range of AP-TRUSTED and the
# guest laptop within range of AP-GUEST.
set_wpa2(ap_trusted, "CloudGuard-Home", WIFI["CloudGuard-Home"])
set_wpa2(ap_guest, "CloudGuard-Guest", WIFI["CloudGuard-Guest"])
set_wpa2(phone, "CloudGuard-Home", WIFI["CloudGuard-Home"])
set_wpa2(tablet, "CloudGuard-Home", WIFI["CloudGuard-Home"])
set_wpa2(laptop, "CloudGuard-Home", WIFI["CloudGuard-Home"])
set_wpa2(guest_laptop, "CloudGuard-Guest", WIFI["CloudGuard-Guest"])

# --------------------------------------------------------------------------- #
# IoT registration server + PT automation rules
# --------------------------------------------------------------------------- #
iot_devices: list[tuple[str, str, str]] = []
serial_of: dict[str, str] = {}
for (sid, name, _vlan), (_room, _iname, model, _ivlan, _inote) in zip(iot_sids, IOT):
    serial = (_dev(sid).findtext("ENGINE/SERIALNUMBER") or "").strip()
    serial_of[name] = serial
    iot_devices.append((serial, name, IOT_TYPE[model]))


def _action(device: str, state: str, value: str) -> dict:
    return {"serialNum": serial_of[device], "stateName": state,
            "stateValue": str(value), "type": "deviceState"}


def _num_cond(device: str, state: str, op: str, threshold: float) -> dict:
    return {"num1": threshold, "num2": threshold, "operator": op,
            "serialNum": serial_of[device], "stateName": state,
            "type": "deviceNumberState"}


def _bool_cond(device: str, state: str, value: str = "1") -> dict:
    return {"serialNum": serial_of[device], "stateName": state,
            "type": "deviceBoolState", "value": value}


def _rule(name: str, cond: dict, actions: list[dict]) -> dict:
    return {"actions": actions,
            "condition": {"conditions": [cond], "operator": "and",
                          "type": "logicalGroup"},
            "enabled": True, "lastError": "", "name": name}


RULES = [
    _rule(
        "Leak alarm",
        _num_cond("Leak-Kitchen", "Level", ">", 0.5),
        [_action("Siren-Garage", "On", "1"),
         _action("Light-Living", "On", "1")],
    ),
    _rule(
        "Smoke alarm",
        _num_cond("Smoke-Kitchen", "Level", ">", 0.4),
        [_action("Siren-Garage", "On", "1"),
         _action("DoorLock-Entrance", "On", "1"),
         _action("Window-Master", "On", "1"),
         _action("Light-Living", "On", "1")],
    ),
    _rule(
        "Motion light",
        _bool_cond("Motion-Living", "On"),
        [_action("Light-Living", "On", "1")],
    ),
    _rule(
        "Soil irrigation",
        _num_cond("Soil-Garden", "Level", "<", 20.0),
        [_action("Irrigation-Garden", "Status", "1")],
    ),
]


def set_iot_server(sid: str) -> None:
    eng = _dev(sid).find("ENGINE")
    if eng is None:
        return
    for tag in ("IOE_USER_MANAGER", "REGISTRATION_SEVER"):
        e = eng.find(tag)
        if e is not None:
            eng.remove(e)

    um = ET.Element("IOE_USER_MANAGER")
    user = ET.SubElement(ET.SubElement(um, "USERS"), "USER")
    ET.SubElement(user, "NAME").text = "admin"
    ET.SubElement(user, "PASSWORD").text = "CloudGuard@123"
    devices = ET.SubElement(user, "DEVICES")
    for serial, alias, typ in iot_devices:
        d = ET.SubElement(devices, "IOE_DEVICE")
        ET.SubElement(d, "NAME")
        ET.SubElement(d, "SERIAL").text = serial
        ET.SubElement(d, "ALIAS").text = alias
        ET.SubElement(d, "TYPE").text = typ
    ET.SubElement(user, "IOE_CONDITIONS")
    rules = ET.SubElement(user, "IOE_RULES")
    for rule in RULES:
        ET.SubElement(ET.SubElement(rules, "IOE_RULE"), "JSON").text = json.dumps(
            rule, separators=(",", ":")
        )

    reg = ET.Element("REGISTRATION_SEVER")
    reg.text = "true"
    eng.append(um)
    eng.append(reg)

    http = eng.find("HTTP_SERVER")
    if http is not None:
        if http.find("USERNAME") is not None:
            http.find("USERNAME").text = "admin"
        if http.find("PASSWORD") is not None:
            http.find("PASSWORD").text = "CloudGuard@123"
    https = eng.find("HTTPS_SERVER")
    if https is not None:
        e = https.find("HTTPSENABLED")
        if e is not None:
            e.text = "1"


set_iot_server(iot_server)

# --------------------------------------------------------------------------- #
# Cisco IOS configuration
# --------------------------------------------------------------------------- #
def core_config() -> list[str]:
    c: list[str] = [
        "hostname CORE-SW",
        "no ip domain-lookup",
        "ip domain-name cloudguard.local",
        "service password-encryption",
        "enable secret CloudGuard@123",
        "!",
        "ip routing",
        "!",
    ]
    for vlan in (10, 20, 30, 40, 50, 99):
        c += [f"vlan {vlan}", f" name {VLAN_NAME[vlan]}"]
    c += ["!", "ip access-list extended USERS_IN"]
    c += [
        " permit udp any any eq 67",
        " permit udp any any eq 68",
        " permit udp 192.168.10.0 0.0.0.255 host 192.168.40.10 eq 53",
        " permit tcp 192.168.10.0 0.0.0.255 host 192.168.40.10 eq 53",
        " permit tcp 192.168.10.0 0.0.0.255 host 192.168.40.10 eq 443",
        " permit tcp 192.168.10.0 0.0.0.255 host 192.168.40.10 eq 8080",
        " permit tcp 192.168.10.0 0.0.0.255 host 192.168.40.11 eq 80",
        " permit tcp 192.168.10.0 0.0.0.255 host 192.168.40.11 eq 1883",
        " permit tcp 192.168.10.0 0.0.0.255 host 192.168.40.11 eq 8883",
        " deny ip 192.168.10.0 0.0.0.255 192.168.20.0 0.0.0.255",
        " deny ip 192.168.10.0 0.0.0.255 192.168.30.0 0.0.0.255",
        " deny ip 192.168.10.0 0.0.0.255 192.168.99.0 0.0.0.255",
        " permit ip 192.168.10.0 0.0.0.255 any",
    ]
    c += ["!", "ip access-list extended IOT_IN"]
    c += [
        " permit udp any any eq 67",
        " permit udp any any eq 68",
        " permit tcp 192.168.20.0 0.0.0.255 host 192.168.40.11 eq 80",
        " permit tcp 192.168.20.0 0.0.0.255 host 192.168.40.11 eq 443",
        " permit tcp 192.168.20.0 0.0.0.255 host 192.168.40.11 eq 1883",
        " permit tcp 192.168.20.0 0.0.0.255 host 192.168.40.11 eq 8883",
        " permit udp 192.168.20.0 0.0.0.255 host 192.168.40.10 eq 53",
        " permit udp 192.168.20.0 0.0.0.255 host 192.168.40.11 eq 53",
        " deny ip 192.168.20.0 0.0.0.255 192.168.10.0 0.0.0.255",
        " deny ip 192.168.20.0 0.0.0.255 192.168.30.0 0.0.0.255",
        " deny ip 192.168.20.0 0.0.0.255 192.168.40.0 0.0.0.255",
        " deny ip 192.168.20.0 0.0.0.255 192.168.50.0 0.0.0.255",
        " deny ip 192.168.20.0 0.0.0.255 192.168.99.0 0.0.0.255",
        " permit ip 192.168.20.0 0.0.0.255 any",
    ]
    c += ["!", "ip access-list extended SECURITY_IN"]
    c += [
        " permit udp any any eq 67",
        " permit udp any any eq 68",
        " permit tcp 192.168.30.0 0.0.0.255 host 192.168.40.10 eq 443",
        " permit tcp 192.168.30.0 0.0.0.255 host 192.168.40.10 eq 8080",
        " permit tcp 192.168.30.0 0.0.0.255 host 192.168.40.11 eq 80",
        " permit tcp 192.168.30.0 0.0.0.255 host 192.168.40.11 eq 443",
        " permit tcp 192.168.30.0 0.0.0.255 host 192.168.40.11 eq 1883",
        " permit udp 192.168.30.0 0.0.0.255 host 192.168.40.10 eq 53",
        " permit tcp 192.168.30.0 0.0.0.255 host 192.168.40.10 eq 53",
        " deny ip 192.168.30.0 0.0.0.255 192.168.10.0 0.0.0.255",
        " deny ip 192.168.30.0 0.0.0.255 192.168.20.0 0.0.0.255",
        " deny ip 192.168.30.0 0.0.0.255 192.168.40.0 0.0.0.255",
        " deny ip 192.168.30.0 0.0.0.255 192.168.50.0 0.0.0.255",
        " deny ip 192.168.30.0 0.0.0.255 192.168.99.0 0.0.0.255",
        " permit ip 192.168.30.0 0.0.0.255 any",
    ]
    c += ["!", "ip access-list extended GUEST_IN"]
    c += [
        " permit udp any any eq 67",
        " permit udp any any eq 68",
        " permit udp 192.168.50.0 0.0.0.255 host 192.168.40.10 eq 53",
        " permit tcp 192.168.50.0 0.0.0.255 host 192.168.40.10 eq 53",
        " deny ip 192.168.50.0 0.0.0.255 192.168.0.0 0.0.255.255",
        " deny ip 192.168.50.0 0.0.0.255 10.0.0.0 0.0.0.3",
        " permit ip 192.168.50.0 0.0.0.255 any",
    ]
    c += ["!", "ip access-list extended MGMT_IN"]
    c += [
        " permit ip host 192.168.99.10 any",
        " deny ip any any",
    ]

    # Access ports: (port, vlan, description, max MACs)
    access = [
        ("1", 10, "AP-TRUSTED", 10),
        ("2", 50, "AP-GUEST", 10),
        ("3", 40, "CLOUDGUARD-SRV", 2),
        ("4", 40, "IOT-REG-SRV", 2),
        ("5", 99, "ADMIN-PC", 2),
        ("6", 10, "DESKTOP-USER", 2),
        ("7", 10, "LAPTOP-USER", 2),
        ("8", 50, "GUEST-LAPTOP", 2),
    ]
    for port, vlan, desc, maxmac in access:
        c += [
            f"interface FastEthernet0/{port}",
            " switchport mode access",
            f" switchport access vlan {vlan}",
            " switchport port-security",
            f" switchport port-security maximum {maxmac}",
            " switchport port-security mac-address sticky",
            " switchport port-security violation restrict",
            " spanning-tree portfast",
            f" description {desc}",
        ]
    c += [
        "!",
        "interface GigabitEthernet0/1",
        " no switchport",
        " ip address 10.0.0.2 255.255.255.252",
        " no shutdown",
        " description UPLINK-TO-HOME-RTR",
        "!",
        "interface GigabitEthernet0/2",
        " switchport trunk encapsulation dot1q",
        " switchport mode trunk",
        " switchport trunk allowed vlan 10,20,30,40,50,99",
        " no shutdown",
        " description TRUNK-TO-IOT-SWITCHES",
    ]
    for vlan in (10, 20, 30, 40, 50, 99):
        c += [
            "!",
            f"interface Vlan{vlan}",
            f" ip address {VLAN_GW[vlan]} 255.255.255.0",
            " no shutdown",
        ]
        acl = {10: "USERS_IN", 20: "IOT_IN", 30: "SECURITY_IN",
               50: "GUEST_IN", 99: "MGMT_IN"}.get(vlan)
        if acl:
            c.append(f" ip access-group {acl} in")
    c += ["!", "ip route 0.0.0.0 0.0.0.0 10.0.0.1"]
    for vlan in (10, 20, 30, 50):
        c.append(f"ip dhcp excluded-address {VLAN_GW[vlan]} 192.168.{vlan}.99")
    c += ["!"]
    for vlan in (10, 20, 30, 50):
        c += [
            f"ip dhcp pool {VLAN_NAME[vlan]}",
            f" network 192.168.{vlan}.0 255.255.255.0",
            f" default-router {VLAN_GW[vlan]}",
            f" dns-server {DNS}",
            " lease 0 8",
        ]
    c += [
        "!",
        "username admin privilege 15 secret CloudGuard@123",
        "line con 0",
        " login local",
        "line vty 0 4",
        " login local",
        " transport input ssh",
        "ip ssh version 2",
        "!",
        "logging host 192.168.40.10",
        "logging trap informational",
        "snmp-server community cloudguard RO",
        "snmp-server host 192.168.40.10 version 2c cloudguard",
        "!",
        "interface range FastEthernet0/9-24",
        " shutdown",
        "end",
    ]
    return c


def home_config() -> list[str]:
    return [
        "hostname HOME-RTR",
        "no ip domain-lookup",
        "ip domain-name cloudguard.local",
        "service password-encryption",
        "enable secret CloudGuard@123",
        "!",
        "access-list 1 permit 192.168.0.0 0.0.255.255",
        "!",
        "ip access-list extended WAN_IN",
        " permit tcp 203.0.113.0 0.0.0.255 host 192.0.2.2 eq 22",
        " deny ip 203.0.113.0 0.0.0.255 192.168.0.0 0.0.255.255",
        " deny ip 203.0.113.0 0.0.0.255 10.0.0.0 0.0.0.3",
        " deny ip any 192.168.0.0 0.0.255.255",
        " deny ip any 10.0.0.0 0.0.0.3",
        " permit ip any any",
        "!",
        "interface GigabitEthernet0/0",
        " ip address 192.0.2.2 255.255.255.252",
        " ip nat outside",
        " ip access-group WAN_IN in",
        " no shutdown",
        " description WAN-TO-ISP",
        "!",
        "interface GigabitEthernet0/1",
        " ip address 10.0.0.1 255.255.255.252",
        " ip nat inside",
        " no shutdown",
        " description LAN-TO-CORE",
        "!",
        "interface GigabitEthernet0/2",
        " shutdown",
        "!",
        "ip route 0.0.0.0 0.0.0.0 192.0.2.1",
        "ip route 192.168.0.0 255.255.0.0 10.0.0.2",
        "!",
        "ip nat inside source list 1 interface GigabitEthernet0/0 overload",
        "!",
        "username admin privilege 15 secret CloudGuard@123",
        "line con 0",
        " login local",
        "line vty 0 4",
        " login local",
        " transport input ssh",
        "ip ssh version 2",
        "!",
        "logging host 192.168.40.10",
        "logging trap informational",
        "snmp-server community cloudguard RO",
        "snmp-server host 192.168.40.10 version 2c cloudguard",
        "end",
    ]


def isp_config() -> list[str]:
    return [
        "hostname ISP-RTR",
        "no ip domain-lookup",
        "!",
        "interface GigabitEthernet0/0",
        " ip address 198.51.100.1 255.255.255.252",
        " no shutdown",
        " description TO-INTERNET-CLOUD",
        "!",
        "interface GigabitEthernet0/1",
        " ip address 192.0.2.1 255.255.255.252",
        " no shutdown",
        " description TO-HOME-WAN",
        "!",
        "interface GigabitEthernet0/2",
        " ip address 203.0.113.1 255.255.255.0",
        " no shutdown",
        " description TO-ATTACKER",
        "!",
        "ip route 0.0.0.0 0.0.0.0 198.51.100.2",
        "end",
    ]


def iot_switch_config(name: str, access: list[tuple[int, int]],
                      uplink_ports: tuple[str, ...]) -> list[str]:
    c = [
        f"hostname {name}",
        "no ip domain-lookup",
        "!",
        "vlan 20",
        " name SMART_IOT",
        "vlan 30",
        " name HOME_SECURITY",
        "!",
    ]
    for port in uplink_ports:
        c += [
            f"interface GigabitEthernet{port}",
            " switchport mode trunk",
            " switchport trunk allowed vlan 20,30",
        ]
    for port, vlan in access:
        c += [
            f"interface FastEthernet0/{port}",
            " switchport mode access",
            f" switchport access vlan {vlan}",
            " switchport port-security",
            " switchport port-security maximum 1",
            " switchport port-security mac-address sticky",
            " switchport port-security violation restrict",
            " spanning-tree portfast",
        ]
    used = {p for p, _ in access}
    first_spare = max(used) + 1
    if first_spare <= 24:
        c += ["!", f"interface range FastEthernet0/{first_spare}-24", " shutdown"]
    c += ["end"]
    return c


# Build access port lists for the two IoT switches.
sw1_access = [(i + 1, vlan) for i, (_sid, _n, vlan) in enumerate(iot_sids[:SW1_COUNT])]
sw2_access = [(i + 1, vlan) for i, (_sid, _n, vlan) in enumerate(iot_sids[SW1_COUNT:])]

# Attach configs (replace the template RUNNINGCONFIG).
def attach_config(sid: str, lines: list[str]) -> None:
    eng = _dev(sid).find("ENGINE")
    if eng is None:
        raise RuntimeError("device has no ENGINE")
    for rc in list(eng.findall("RUNNINGCONFIG")):
        eng.remove(rc)
    rc = ET.SubElement(eng, "RUNNINGCONFIG")
    for line in lines:
        ET.SubElement(rc, "LINE").text = line


configs = {
    "CORE-SW": core_config(),
    "HOME-RTR": home_config(),
    "ISP-RTR": isp_config(),
    "SW-IOT-1": iot_switch_config("SW-IOT-1", sw1_access, ("0/1", "0/2")),
    "SW-IOT-2": iot_switch_config("SW-IOT-2", sw2_access, ("0/1",)),
}
for name, lines in configs.items():
    attach_config({"CORE-SW": core, "HOME-RTR": home, "ISP-RTR": isp,
                   "SW-IOT-1": sw1, "SW-IOT-2": sw2}[name], lines)

config_dir = HERE / "configs"
config_dir.mkdir(exist_ok=True)
for name, lines in configs.items():
    (config_dir / f"{name}.cfg").write_text("\n".join(lines) + "\n", encoding="utf-8")

# --------------------------------------------------------------------------- #
# Cabling
# --------------------------------------------------------------------------- #
# WAN / Internet / attacker
lab.connect(cloud, "Ethernet6", isp, "GigabitEthernet0/0")
lab.connect(isp, "GigabitEthernet0/1", home, "GigabitEthernet0/0")
lab.connect(isp, "GigabitEthernet0/2", attacker, "FastEthernet0")

# Home router -> core (routed /30)
lab.connect(home, "GigabitEthernet0/1", core, "GigabitEthernet0/1")

# Core -> IoT switch chain
lab.connect(core, "GigabitEthernet0/2", sw1, "GigabitEthernet0/1")
lab.connect(sw1, "GigabitEthernet0/2", sw2, "GigabitEthernet0/1")

# Core access ports
lab.connect(core, "FastEthernet0/1", ap_trusted, "Port 0")
lab.connect(core, "FastEthernet0/2", ap_guest, "Port 0")
lab.connect(core, "FastEthernet0/3", cg_server, "FastEthernet0")
lab.connect(core, "FastEthernet0/4", iot_server, "FastEthernet0")
lab.connect(core, "FastEthernet0/5", admin_pc, "FastEthernet0")
lab.connect(core, "FastEthernet0/6", desktop, "FastEthernet0")
lab.connect(core, "FastEthernet0/7", laptop, "FastEthernet0")
lab.connect(core, "FastEthernet0/8", guest_laptop, "FastEthernet0")

# IoT endpoints -> access switch ports
for idx, (sid, _name, _vlan) in enumerate(iot_sids):
    if idx < SW1_COUNT:
        sw, port = sw1, idx + 1
    else:
        sw, port = sw2, idx - SW1_COUNT + 1
    lab.connect(sw, f"FastEthernet0/{port}", sid, "FastEthernet0")

# --------------------------------------------------------------------------- #
# Export + summary
# --------------------------------------------------------------------------- #
add_room_shapes()
lab.save(OUT)
print(f"wrote {OUT} ({OUT.stat().st_size:,} bytes)")
print(f"devices: {lab.device_count}  links: {lab.link_count}")
