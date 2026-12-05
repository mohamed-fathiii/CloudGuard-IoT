#!/usr/bin/env node
/**
 * Raspberry Pi bridge (deploy to /home/khaled/cloudguard-bridge).
 * Receives PT/SBC JSON over HTTP and publishes to AWS IoT Core over MQTT TLS.
 * Uses EXISTING certs/keys on Pi via env vars. No secrets in code.
 */
import http from "node:http";
import { normalizeBridgeEvent, DedupeCache } from "./bridge-core.mjs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const mqtt = require("mqtt"); // install on Pi: npm i mqtt

const PORT = Number(process.env.BRIDGE_PORT || 8080);
const HOST = process.env.MQTT_HOST || "a12el6od96irvl-ats.iot.eu-north-1.amazonaws.com";
const MPORT = Number(process.env.MQTT_PORT || 8883);
const CLIENT_ID = process.env.MQTT_CLIENT_ID || "CloudGuard-PT-Bridge-01";
const TOPIC = process.env.MQTT_TOPIC || ""; // empty = per-device topic
const opts = {
  host: HOST, port: MPORT, clientId: CLIENT_ID, protocol: "mqtts",
  ca: process.env.MQTT_CA ? require("node:fs").readFileSync(process.env.MQTT_CA) : undefined,
  cert: process.env.MQTT_CERT ? require("node:fs").readFileSync(process.env.MQTT_CERT) : undefined,
  key: process.env.MQTT_KEY ? require("node:fs").readFileSync(process.env.MQTT_KEY) : undefined,
  rejectUnauthorized: true, reconnectPeriod: 5000,
};
const client = mqtt.connect(opts);
client.on("connect", () => console.log(JSON.stringify({ts:new Date().toISOString(),stage:"mqtt",status:"connected",clientId:CLIENT_ID})));
client.on("error", (e) => console.error(JSON.stringify({ts:new Date().toISOString(),stage:"mqtt",status:"error",message:e.message})));

const dedupe = new DedupeCache(5000);

const server = http.createServer(async (req, res) => {
  if (req.method !== "POST" || req.url !== "/events") { res.writeHead(404); return res.end("not found"); }
  let body = "";
  for await (const chunk of req) body += chunk;
  let input; try { input = JSON.parse(body); } catch { res.writeHead(400); return res.end("invalid json"); }
  const out = normalizeBridgeEvent(input, new Date());
  if (!out.ok) { res.writeHead(400); return res.end(JSON.stringify({ok:false,errors:out.errors})); }
  if (!dedupe.add(out.eventUid)) { res.writeHead(200); return res.end(JSON.stringify({ok:true,duplicate:true,eventUid:out.eventUid})); }
  const topic = TOPIC || out.topic;
  const payload = JSON.stringify({ eventUid: out.eventUid, ...out.normalized });
  client.publish(topic, payload, { qos: 1 }, (err) => {
    if (err) {
      console.error(JSON.stringify({ts:new Date().toISOString(),stage:"publish",status:"error",eventUid:out.eventUid,message:err.message}));
      res.writeHead(502); return res.end(JSON.stringify({ok:false,error:"publish_failed"}));
    }
    console.log(JSON.stringify({ts:new Date().toISOString(),stage:"publish",status:"ok",eventUid:out.eventUid,deviceId:out.normalized.sourceId,topic}));
    res.writeHead(200); res.end(JSON.stringify({ok:true,eventUid:out.eventUid,topic}));
  });
});
server.listen(PORT, () => console.log(JSON.stringify({ts:new Date().toISOString(),stage:"bridge",status:"listening",port:PORT})));
