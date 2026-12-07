#!/usr/bin/env python3
"""
CloudGuard PT Sync Helper (Windows/local)
- Polls Packet Tracer topology via packet-tracer-mcp (stdio) every SYNC_INTERVAL seconds
- Upserts devices into CloudGuard via /api/v1/devices/import
- Optional: local HTTP endpoint on 127.0.0.1:8765/sync for the web UI "Scan" button

Run:
  python tools/pt-sync-helper.py
Env (optional):
  CLOUDGUARD_URL=https://cloudguard.coreitgroup.org
  SYNC_INTERVAL=30
"""
import json, os, re, subprocess, sys, threading, time, urllib.request
from http.server import BaseHTTPRequestHandler, HTTPServer

CLOUDGUARD_URL = os.environ.get("CLOUDGUARD_URL", "https://cloudguard.coreitgroup.org").rstrip("/")
SYNC_INTERVAL = int(os.environ.get("SYNC_INTERVAL", "30"))
PORT = int(os.environ.get("PT_SYNC_PORT", "8765"))
MCP_CMD = ["uvx", "--from", "packet-tracer-mcp[ui]", "packet-tracer-mcp", "--stdio"]

def log(msg):
    print(time.strftime("%H:%M:%S"), msg, flush=True)

def mcp_call(tool_name, arguments=None):
    """Minimal MCP stdio client: initialize + tools/call."""
    proc = subprocess.Popen(MCP_CMD, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    def send(obj):
        line = json.dumps(obj).encode("utf-8") + b"\n"
        proc.stdin.write(line)
        proc.stdin.flush()
    def recv():
        # read lines until we get a JSON-RPC response (has 'id')
        while True:
            line = proc.stdout.readline()
            if not line:
                return None
            line = line.strip()
            if not line:
                continue
            try:
                obj = json.loads(line.decode("utf-8", errors="ignore"))
            except Exception:
                continue
            if isinstance(obj, dict):
                return obj
    try:
        send({"jsonrpc":"2.0","id":1,"method":"initialize","params":{
            "protocolVersion":"2024-11-05",
            "capabilities":{},
            "clientInfo":{"name":"cloudguard-pt-sync","version":"1.0"}
        }})
        # read until response id=1
        while True:
            msg = recv()
            if msg is None:
                raise RuntimeError("mcp closed during initialize")
            if msg.get("id") == 1:
                break
        send({"jsonrpc":"2.0","method":"notifications/initialized","params":{}})
        send({"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":tool_name,"arguments":arguments or {}}})
        while True:
            msg = recv()
            if msg is None:
                raise RuntimeError("mcp closed during tool call")
            if msg.get("id") == 2:
                if "error" in msg:
                    raise RuntimeError(msg["error"])
                return msg.get("result", {})
    finally:
        try:
            proc.stdin.close()
        except Exception:
            pass
        try:
            proc.kill()
        except Exception:
            pass

def parse_topology(text):
    # text like "DEVICES:56|LINKS:55..." plus lines "  NAME  [MODEL]  (PORTS)"
    devices = []
    for line in text.splitlines():
        m = re.match(r"\s*(\S.+?)\s+\[([^\]]+)\]\s*(?:\((.*)\))?\s*$", line)
        if not m:
            continue
        name, model, ports = m.group(1).strip(), m.group(2).strip(), (m.group(3) or "").strip()
        # skip link lines
        if "--" in line or ")))" in line:
            continue
        devices.append({"name": name, "model": model, "ports": ports})
    return devices

def map_type(name, model):
    m = model.lower(); n = name.lower()
    if 'router' in m or model == '2911': return 'ROUTER'
    if 'switch' in m or '3560' in m or '2960' in m: return 'SWITCH'
    if 'accesspoint' in m or name.startswith('AP-'): return 'ACCESS_POINT'
    if 'server' in m: return 'SERVER'
    if m == 'pc-pt' or name in ('ATTACKER-PC','DESKTOP-USER','ADMIN-PC'): return 'WORKSTATION'
    if 'laptop' in m: return 'LAPTOP'
    if 'smartphone' in m: return 'SMARTPHONE'
    if 'tablet' in m: return 'TABLET'
    if 'cloud' in m: return 'CLOUD'
    if 'webcam' in m or 'camera' in n: return 'CAMERA'
    if 'door' in n or 'lock' in n or 'garage door' in m or 'rfid' in m or 'doorbell' in n: return 'SMART_LOCK'
    if any(x in m for x in ['motion detector','smoke detector','co detector','temperature monitor','humidity monitor','water level monitor']) or any(x in n for x in ['motion','smoke','gas','temp','humidity','leak','soil']): return 'SENSOR'
    if any(x in m for x in ['light','fan','air conditioner','home speaker','siren','lawn sprinkler','appliance','window','smart led']) or name[:3] in ('TV-','Fri','Was','Cof'): return 'SMART_DEVICE'
    if 'power distribution' in m: return 'POWER_DEVICE'
    return 'IOT_DEVICE'

def location(name):
    parts = name.split('-')
    if len(parts) >= 2:
        loc = parts[-1]
        known = {'Living':'Living Room','Kitchen':'Kitchen','Master':'Master Bedroom','Secondary':'Secondary Bedroom','Bath':'Bathroom','Garage':'Garage','Entrance':'Entrance','Garden':'Garden','IOT':'IoT Network','TRUSTED':'Trusted Network','GUEST':'Guest Network'}
        if loc in known: return known[loc]
    if name in ('CORE-SW','SW-IOT-1','SW-IOT-2'): return 'Network Rack'
    if name in ('HOME-RTR','ISP-RTR','INTERNET'): return 'Network Edge'
    if name in ('CLOUDGUARD-SRV','IOT-REG-SRV'): return 'Server VLAN'
    if name in ('ADMIN-PC','DESKTOP-USER','LAPTOP-USER'): return 'User VLAN'
    if name in ('GUEST-LAPTOP','SMARTPHONE-USER','TABLET-USER'): return 'Guest/User Network'
    if name == 'ATTACKER-PC': return 'External'
    if name.startswith('AP-'): return 'Wireless'
    return 'Packet Tracer Lab'

def first_ip(ports):
    ips = re.findall(r'([A-Za-z0-9/]+)=(\d+\.\d+\.\d+\.\d+)/', ports)
    for iface, ip in ips:
        if not iface.lower().startswith('vlan') and not ip.startswith('0.'):
            return ip
    for iface, ip in ips:
        if not ip.startswith('0.'):
            return ip
    return None

def build_payload(devices):
    out = []
    for d in devices:
        name, model, ports = d['name'], d['model'], d['ports']
        out.append({
            "deviceName": name,
            "deviceType": map_type(name, model),
            "manufacturer": "Cisco Packet Tracer",
            "model": model,
            "ipAddress": first_ip(ports),
            "location": location(name),
            "status": "ONLINE",
            "environment": "PRODUCTION",
            "isSimulated": False,
        })
    return {"actor": "pt-sync-helper", "devices": out}

def push_to_cloudguard(payload):
    data = json.dumps(payload).encode("utf-8")
    req = urllib.request.Request(
        CLOUDGUARD_URL + "/api/v1/devices/import",
        data=data,
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=30) as resp:
        return json.loads(resp.read().decode("utf-8"))

def fetch_pending_commands():
    req = urllib.request.Request(CLOUDGUARD_URL + "/api/v1/device-commands?status=PENDING", method="GET")
    with urllib.request.urlopen(req, timeout=20) as resp:
        body = json.loads(resp.read().decode("utf-8"))
    return ((body.get("data") or {}).get("commands") or [])

def ack_command(cmd_id, status, error=None):
    data = json.dumps({"id": cmd_id, "status": status, "error": error}).encode("utf-8")
    req = urllib.request.Request(
        CLOUDGUARD_URL + "/api/v1/device-commands/ack",
        data=data,
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=20) as resp:
        return json.loads(resp.read().decode("utf-8"))

def apply_power_command(cmd):
    action = cmd.get("action")
    name = cmd.get("device_name") or cmd.get("deviceName")
    on = True if action == "POWER_ON" else False
    res = mcp_call("pt_device_power", {"device": name, "on": on})
    # extract text result
    text = ""
    if isinstance(res, dict):
        if "content" in res and isinstance(res["content"], list):
            text = "\n".join(c.get("text","") for c in res["content"] if isinstance(c, dict))
        elif "result" in res:
            text = str(res["result"])
        else:
            text = json.dumps(res)
    return text

def process_commands():
    cmds = fetch_pending_commands()
    for cmd in cmds:
        cid = cmd.get("id")
        try:
            out = apply_power_command(cmd)
            ack_command(cid, "DONE", None)
            log(f"cmd DONE {cmd.get('action')} {cmd.get('device_name')}: {out[:120]}")
        except Exception as e:
            try:
                ack_command(cid, "FAILED", str(e)[:400])
            except Exception:
                pass
            log(f"cmd FAILED {cmd.get('action')} {cmd.get('device_name')}: {e}")

def sync_once():
    res = mcp_call("pt_query_topology", {})
    # result may be {"content":[{"type":"text","text":"..."}]} or {"result":"..."}
    text = ""
    if isinstance(res, dict):
        if "content" in res and isinstance(res["content"], list):
            text = "\n".join(c.get("text","") for c in res["content"] if isinstance(c, dict))
        elif "result" in res:
            text = str(res["result"])
        else:
            text = json.dumps(res)
    else:
        text = str(res)
    if "DEVICES:0" in text and "LINKS:0" in text:
        return {"ok": False, "error": "PT topology empty (0 devices). Is the right .pkt open?", "found": 0}
    devices = parse_topology(text)
    if not devices:
        return {"ok": False, "error": "No devices parsed from topology", "rawHead": text[:200], "found": 0}
    payload = build_payload(devices)
    r = push_to_cloudguard(payload)
    return {"ok": True, "found": len(devices), "upserted": (r.get("data") or {}).get("upserted", len(devices)), "message": r.get("message")}

last = {"ok": None, "msg": "not run yet"}

def loop():
    global last
    while True:
        try:
            r = sync_once()
            last = r
            log(f"sync: {r.get('message') or r}")
        except Exception as e:
            last = {"ok": False, "error": str(e)}
            log(f"sync error: {e}")
        try:
            process_commands()
        except Exception as e:
            log(f"cmd poll error: {e}")
        time.sleep(SYNC_INTERVAL)

class Handler(BaseHTTPRequestHandler):
    def _cors(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET,POST,OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
    def do_OPTIONS(self):
        self.send_response(204); self._cors(); self.end_headers()
    def do_GET(self):
        if self.path in ("/sync", "/scan", "/"):
            try:
                r = sync_once()
            except Exception as e:
                r = {"ok": False, "error": str(e)}
            body = json.dumps(r).encode("utf-8")
            self.send_response(200 if r.get("ok") else 500)
            self.send_header("Content-Type", "application/json")
            self._cors()
            self.end_headers()
            self.wfile.write(body)
        elif self.path == "/status":
            body = json.dumps(last).encode("utf-8")
            self.send_response(200); self.send_header("Content-Type","application/json"); self._cors(); self.end_headers(); self.wfile.write(body)
        else:
            self.send_response(404); self._cors(); self.end_headers()
    def do_POST(self):
        self.do_GET()
    def log_message(self, fmt, *args):
        pass

if __name__ == "__main__":
    log(f"CloudGuard PT Sync Helper starting (interval={SYNC_INTERVAL}s, port={PORT})")
    log(f"CloudGuard: {CLOUDGUARD_URL}")
    t = threading.Thread(target=loop, daemon=True)
    t.start()
    srv = HTTPServer(("127.0.0.1", PORT), Handler)
    log(f"Local endpoint: http://127.0.0.1:{PORT}/sync")
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        log("stopped")
