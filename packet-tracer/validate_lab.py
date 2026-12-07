#!/usr/bin/env python3
"""Validate the generated CloudGuard Smart Home .pkt offline.

Checks:
  * every LINK endpoint points at an existing SAVE_REF_ID
  * every cable port name is a real port on that device model
  * device names and SAVE_REF_IDs are unique
  * MAC/BIA addresses are unique
  * VLAN / ACL / DHCP / static-IP intent is present in the configs
  * the container round-trips byte-for-byte
Exit code 0 = all checks passed.
"""

from __future__ import annotations

import json
import sys
import xml.etree.ElementTree as ET
from collections import Counter
from pathlib import Path

from pkt_core.codec import decode, encode_bytes

HERE = Path(__file__).resolve().parent
PKT = HERE / "CloudGuard-SmartHome.pkt"

# Ports that exist on each model we place. End devices and IoT "things" expose
# one FastEthernet0; the numbers are the physical port counts from the models.
SWITCH_LIKE = {"3560-24PS", "2960-24TT"}
ROUTER_LIKE = {"2911"}
END_DEVICE = {
    "PC-PT", "Server-PT", "Laptop-PT", "AccessPoint-PT",
    "Appliance(0)", "Light", "Fan", "Air Conditioner", "Home Speaker",
    "Motion Detector", "Temperature Monitor", "Smoke Detector", "CO Detector",
    "Humidity Monitor", "Water Level Monitor", "Smart LED", "Garage Door",
    "Siren", "Webcam", "Door", "Window", "RFID Reader", "Lawn Sprinkler",
}  # fmt: skip
WIRELESS_ONLY = {"SMARTPHONE-PT", "TabletPC-PT"}
CLOUD_PORTS = {"Serial0", "Serial1", "Serial2", "Serial3", "Ethernet6"}
NON_IOT = {
    "CORE-SW", "HOME-RTR", "ISP-RTR", "INTERNET", "ATTACKER-PC",
    "SW-IOT-1", "SW-IOT-2", "AP-TRUSTED", "AP-GUEST", "CLOUDGUARD-SRV",
    "IOT-REG-SRV", "ADMIN-PC", "DESKTOP-USER", "LAPTOP-USER", "GUEST-LAPTOP",
    "SMARTPHONE-USER", "TABLET-USER",
}  # fmt: skip


def allowed_ports(model: str) -> set[str]:
    if model in SWITCH_LIKE:
        return (
            {f"FastEthernet0/{i}" for i in range(1, 25)}
            | {f"GigabitEthernet0/{i}" for i in range(1, 3)}
        )
    if model in ROUTER_LIKE:
        return {f"GigabitEthernet0/{i}" for i in range(0, 3)}
    if model == "Cloud-PT":
        return CLOUD_PORTS
    if model == "AccessPoint-PT":
        return {"Port 0", "Port 1"}
    if model in END_DEVICE:
        return {"FastEthernet0"}
    if model in WIRELESS_ONLY:
        return set()
    return set()


def text(el: ET.Element, path: str) -> str:
    v = el.findtext(path)
    return (v or "").strip()


def main() -> int:
    errors: list[str] = []
    warnings: list[str] = []

    raw = PKT.read_bytes()
    xml = decode(PKT).xml
    root = ET.fromstring(xml)
    net = root.find("NETWORK")
    if net is None:
        print("FAIL: no NETWORK element")
        return 1

    devices = net.findall("DEVICES/DEVICE")
    links = net.findall("LINKS/LINK")
    print(f"file        : {PKT.name} ({len(raw):,} bytes)")
    print(f"xml         : {len(xml):,} bytes")
    print(f"devices     : {len(devices)}")
    print(f"links       : {len(links)}")

    # --- index devices ---------------------------------------------------- #
    by_id: dict[str, dict] = {}
    names: list[str] = []
    sids: list[str] = []
    macs: list[str] = []
    models: Counter[str] = Counter()

    for d in devices:
        eng = d.find("ENGINE")
        if eng is None:
            errors.append("device without ENGINE")
            continue
        sid = text(eng, "SAVE_REF_ID")
        name = text(eng, "NAME")
        model = (eng.find("TYPE").get("model") if eng.find("TYPE") is not None else "") or ""
        names.append(name)
        sids.append(sid)
        models[model] += 1
        by_id[sid] = {"name": name, "model": model, "el": d}
        for tag in ("MACADDRESS", "BIA"):
            for e in d.iter(tag):
                if (e.text or "").strip():
                    macs.append(e.text.strip())

    for label, seq in (("device name", names), ("SAVE_REF_ID", sids)):
        dup = [k for k, v in Counter(seq).items() if v > 1]
        if dup:
            errors.append(f"duplicate {label}: {dup[:5]}")
    dup_mac = [k for k, v in Counter(macs).items() if v > 1]
    if dup_mac:
        errors.append(f"duplicate MAC/BIA: {dup_mac[:5]}")

    # --- links ------------------------------------------------------------ #
    for i, link in enumerate(links):
        cab = link.find("CABLE")
        if cab is None:
            errors.append(f"link {i}: no CABLE")
            continue
        froms = [e.text for e in cab.findall("FROM")]
        tos = [e.text for e in cab.findall("TO")]
        ports = [e.text for e in cab.findall("PORT")]
        if len(froms) != 1 or len(tos) != 1 or len(ports) != 2:
            errors.append(f"link {i}: malformed endpoints {froms} {tos} {ports}")
            continue
        a, b, pa, pb = froms[0], tos[0], ports[0], ports[1]
        for sid, port in ((a, pa), (b, pb)):
            if sid not in by_id:
                errors.append(f"link {i}: unknown device id {sid!r}")
                continue
            model = by_id[sid]["model"]
            ok = allowed_ports(model)
            if port not in ok:
                errors.append(
                    f"link {i}: {by_id[sid]['name']} ({model}) has no port {port!r}"
                )

    # --- required config lines -------------------------------------------- #
    def cfg(name: str) -> str:
        for d in devices:
            eng = d.find("ENGINE")
            if eng is not None and text(eng, "NAME") == name:
                return "\n".join((ln.text or "") for ln in eng.iter("LINE"))
        return ""

    core_cfg = cfg("CORE-SW")
    home_cfg = cfg("HOME-RTR")
    isp_cfg = cfg("ISP-RTR")
    sw1_cfg = cfg("SW-IOT-1")
    sw2_cfg = cfg("SW-IOT-2")

    expectations = {
        "CORE-SW": [
            "ip routing", "vlan 10", "vlan 20", "vlan 30", "vlan 40",
            "vlan 50", "vlan 99",
            "interface Vlan10", "ip address 192.168.10.1 255.255.255.0",
            "ip access-group USERS_IN in",
            "ip access-group IOT_IN in", "ip access-group SECURITY_IN in",
            "ip access-group GUEST_IN in", "ip access-group MGMT_IN in",
            "ip dhcp pool HOME_USERS", "ip dhcp pool SMART_IOT",
            "ip dhcp pool GUEST_WIFI",
            "ip route 0.0.0.0 0.0.0.0 10.0.0.1",
            "transport input ssh", "ip ssh version 2",
        ],
        "HOME-RTR": [
            "ip nat outside", "ip nat inside",
            "ip nat inside source list 1 interface GigabitEthernet0/0 overload",
            "ip access-group WAN_IN in", "ip route 0.0.0.0 0.0.0.0 192.0.2.1",
        ],
        "ISP-RTR": [
            "ip address 192.0.2.1 255.255.255.252",
            "ip address 203.0.113.1 255.255.255.0",
        ],
        "SW-IOT-1": ["switchport mode trunk", "vlan 20", "vlan 30"],
        "SW-IOT-2": ["switchport mode trunk", "vlan 20", "vlan 30"],
    }
    for name, needles in expectations.items():
        block = cfg(name)
        for needle in needles:
            if needle not in block:
                errors.append(f"{name}: missing config line {needle!r}")

    # --- addressing ------------------------------------------------------- #
    def first_port(d: ET.Element) -> ET.Element | None:
        return d.find(".//PORT")

    def ip_of(d: ET.Element) -> tuple[str, str, str]:
        p = first_port(d)
        if p is None:
            return ("", "", "")
        return (
            (p.findtext("IP") or "").strip(),
            (p.findtext("PORT_DHCP_ENABLE") or "").strip(),
            (p.findtext("PORT_GATEWAY") or "").strip(),
        )

    expected_static = {
        "CLOUDGUARD-SRV": "192.168.40.10",
        "IOT-REG-SRV": "192.168.40.11",
        "ADMIN-PC": "192.168.99.10",
        "ATTACKER-PC": "203.0.113.66",
        "AP-TRUSTED": "192.168.10.2",
        "AP-GUEST": "192.168.50.2",
    }
    for d in devices:
        eng = d.find("ENGINE")
        if eng is None:
            continue
        name = text(eng, "NAME")
        ip, dhcp, _gw = ip_of(d)
        if name in expected_static:
            if ip != expected_static[name]:
                errors.append(f"{name}: expected static IP {expected_static[name]}, got {ip!r}")
            if dhcp != "false":
                errors.append(f"{name}: expected static IP, got DHCP={dhcp!r}")

    # IoT endpoints should be DHCP clients.
    for d in devices:
        eng = d.find("ENGINE")
        if eng is None:
            continue
        model = (eng.find("TYPE").get("model") if eng.find("TYPE") is not None else "") or ""
        name = text(eng, "NAME")
        if model in END_DEVICE and name not in NON_IOT:
            ip, dhcp, _gw = ip_of(d)
            if dhcp != "true":
                errors.append(f"{name}: IoT endpoint is not set to DHCP (dhcp={dhcp!r})")

    for name in ("DESKTOP-USER", "LAPTOP-USER", "GUEST-LAPTOP"):
        for d in devices:
            eng = d.find("ENGINE")
            if eng is not None and text(eng, "NAME") == name:
                _ip, dhcp, _gw = ip_of(d)
                if dhcp != "true":
                    errors.append(f"{name}: user endpoint is not set to DHCP (dhcp={dhcp!r})")

    # --- WPA2 ------------------------------------------------------------- #
    def by_name(name: str) -> ET.Element | None:
        for d in devices:
            eng = d.find("ENGINE")
            if eng is not None and text(eng, "NAME") == name:
                return d
        return None

    wifi = {
        "AP-TRUSTED": ("CloudGuard-Home", "CloudGuard@123"),
        "AP-GUEST": ("CloudGuard-Guest", "Guest@123"),
        "SMARTPHONE-USER": ("CloudGuard-Home", "CloudGuard@123"),
        "TABLET-USER": ("CloudGuard-Home", "CloudGuard@123"),
        "LAPTOP-USER": ("CloudGuard-Home", "CloudGuard@123"),
        "GUEST-LAPTOP": ("CloudGuard-Guest", "Guest@123"),
    }
    for name, (ssid, key) in wifi.items():
        d = by_name(name)
        common = d.find(".//WIRELESS_COMMON") if d is not None else None
        if common is None:
            errors.append(f"{name}: no WIRELESS_COMMON block")
            continue
        expected = (("SSID", ssid), ("AUTHEN_TYPE", "4"),
                    ("ENCRYPT_TYPE", "4"))
        for tag, val in expected:
            if text(common, tag) != val:
                errors.append(f"{name}: WIRELESS_COMMON/{tag} "
                              f"expected {val!r}, got {text(common, tag)!r}")
        wep = common.find("WEP_PROCESS")
        if wep is None or text(wep, "KEY") != key or text(wep, "ENCRYPTION") != "4":
            errors.append(f"{name}: WPA2-PSK key/encryption is missing")

    # --- IoT server, serials, rules, layout -------------------------------- #
    iot_serials: list[str] = []
    for d in devices:
        eng = d.find("ENGINE")
        if eng is not None and eng.find("IOE_CLIENT") is not None:
            iot_serials.append(text(eng, "SERIALNUMBER"))
    if len(iot_serials) != 35:
        errors.append(f"expected 35 IoT endpoints, found {len(iot_serials)}")
    dup_serial = [s for s, n in Counter(iot_serials).items() if n > 1]
    if dup_serial:
        errors.append(f"duplicate IoT serials: {dup_serial[:5]}")

    srv = by_name("IOT-REG-SRV")
    srv_eng = srv.find("ENGINE") if srv is not None else None
    if srv_eng is None:
        errors.append("IOT-REG-SRV not found")
    else:
        if text(srv_eng, "REGISTRATION_SEVER") != "true":
            errors.append("IOT-REG-SRV: registration service not enabled")
        um = srv_eng.find("IOE_USER_MANAGER")
        if um is None:
            errors.append("IOT-REG-SRV: no IOE_USER_MANAGER")
        else:
            dev_tags = um.findall("USERS/USER/DEVICES/IOE_DEVICE")
            if len(dev_tags) != 35:
                errors.append(f"IoT server device list: expected 35, "
                              f"found {len(dev_tags)}")
            listed = [text(x, "SERIAL") for x in dev_tags]
            unknown = sorted(set(listed) - set(iot_serials))
            if unknown:
                errors.append(f"IoT server lists unknown serials: {unknown[:5]}")
            rule_tags = um.findall("USERS/USER/IOE_RULES/IOE_RULE")
            if len(rule_tags) != 4:
                errors.append(f"IoT automation rules: expected 4, "
                              f"found {len(rule_tags)}")
            for rt in rule_tags:
                try:
                    rule = json.loads(text(rt, "JSON"))
                except json.JSONDecodeError as exc:
                    errors.append(f"IoT rule JSON is invalid: {exc}")
                    continue
                refs = [a.get("serialNum") for a in rule.get("actions", [])]
                refs += [c.get("serialNum") for c in
                         rule.get("condition", {}).get("conditions", [])]
                bad = [r for r in refs if r not in iot_serials]
                if bad:
                    errors.append(f"IoT rule {rule.get('name')!r} references "
                                  f"unknown serials: {bad[:3]}")

    rects = root.findall("RECTANGLES/RECTANGLE")
    notes = root.findall("PHYSICALWORKSPACE/NOTES/NOTE")
    if len(rects) != 8:
        errors.append(f"expected 8 room outlines, found {len(rects)}")
    if len(notes) < 10:
        errors.append(f"expected 10 canvas notes, found {len(notes)}")
    if not any("LIVING ROOM" in (n.findtext("TEXT") or "")
               for n in notes):
        errors.append("room labels are missing from canvas notes")

    # --- container round trip --------------------------------------------- #
    if encode_bytes(xml, "pkt") != raw:
        errors.append("container round-trip is not byte-exact")
    else:
        print("round-trip  : byte-exact")

    # --- report ----------------------------------------------------------- #
    print("\nmodel inventory:")
    for model, count in sorted(models.items()):
        print(f"  {count:2d}  {model}")

    if warnings:
        print("\nwarnings:")
        for w in warnings:
            print(f"  - {w}")
    if errors:
        print("\nFAILURES:")
        for e in errors:
            print(f"  - {e}")
        print(f"\nRESULT: FAILED ({len(errors)} error(s))")
        return 1

    print("\nRESULT: PASSED (0 errors, 0 warnings)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
