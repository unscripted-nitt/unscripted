"use strict";
/*
 * Android key attestation for the Arena contest.
 *
 * The app keeps a signing key in the phone's secure hardware (ArenaTrust.java). Google's
 * certificate chain for that key says: the key is in real hardware (not software or an
 * emulator), which app made it (package name + the app's signing certificate), and whether the
 * phone's software is locked and verified. verifyChain() checks the chain up to Google's root
 * keys and against Google's revocation list, then reads those facts from the attestation
 * extension. verifyRound() checks a round's signature with a registered key.
 */
const crypto = require("crypto");

const PKG = "com.unscriptednitt.app";
const OID_KEY_DESCRIPTION = "1.3.6.1.4.1.11129.2.1.17";
// Public keys of Google's attestation roots (developer.android.com, "Google attestation root
// certificates"): the RSA key shared by the 2016, 2019, 2021 and 2022 roots, and the ECDSA P-384
// "Key Attestation CA1" root that signs chains from 1 February 2026.
const GOOGLE_ROOTS = [
  "MIICIjANBgkqhkiG9w0BAQEFAAOCAg8AMIICCgKCAgEAr7bHgiuxpwHsK7Qui8xUFmOr75gvMsd/dTEDDJdSSxtf6An7xyqpRR90PL2abxM1dEqlXnf2tqw1Ne4Xwl5jlRfdnJLmN0pTy/4lj4/7tv0Sk3iiKkypnEUtR6WfMgH0QZfKHM1+di+y9TFRtv6y//0rb+T+W8a9nsNL/ggjnar86461qO0rOs2cXjp3kOG1FEJ5MVmFmBGtnrKpa73XpXyTqRxB/M0n1n/W9nGqC4FSYa04T6N5RIZGBN2z2MT5IKGbFlbC8UrW0DxW7AYImQQcHtGl/m00QLVWutHQoVJYnFPlXTcHYvASLu+RhhsbDmxMgJJ0mcDpvsC4PjvB+TxywElgS70vE0XmLD+OJtvsBslHZvPBKCOdT0MS+tgSOIfga+z1Z1g7+DVagf7quvmag8jfPioyKvxnK/EgsTUVi2ghzq8wm27ud/mIM7AY2qEORR8Go3TVB4HzWQgpZrt3i5MIlCaY504LzSRiigHCzAPlHws+W0rB5N+er5/2pJKnfBSDiCiFAVtCLOZ7gLiMm0jhO2B6tUXHI/+MRPjy02i59lINMRRev56GKtcd9qO/0kUJWdZTdA2XoS82ixPvZtXQpUpuL12ab+9EaDK8Z4RHJYYfCT3Q5vNAXaiWQ+8PTWm2QgBR/bkwSWc+NpUFgNPN9PvQi8WEg5UmAGMCAwEAAQ==",
  "MHYwEAYHKoZIzj0CAQYFK4EEACIDYgAEI9ojcU7fPlsFCjxy6IRqzgeOoK0b+YsV9FPQywiyw8EQRTkJ9u3qwfnI4DGoSLlBqClTXJfgfCcZvs60FikNMHnu4fkRzObfgDkU2KNXezT9/RQ+XvNslxPHrHCowhGr",
];
const STATUS_URL = "https://android.googleapis.com/attestation/status";

/* ───────── a small DER reader ───────── */
function tlv(b, o) {
  if (o >= b.length) throw new Error("der: end");
  const t0 = b[o];
  const cls = t0 >> 6;
  const cons = (t0 & 0x20) !== 0;
  let tag = t0 & 0x1f;
  let i = o + 1;
  if (tag === 0x1f) {
    tag = 0;
    let x;
    do { x = b[i++]; tag = tag * 128 + (x & 0x7f); } while (x & 0x80);
  }
  let len = b[i++];
  if (len & 0x80) {
    const n = len & 0x7f;
    if (n === 0 || n > 4) throw new Error("der: length");
    len = 0;
    for (let k = 0; k < n; k++) len = len * 256 + b[i++];
  }
  const end = i + len;
  if (end > b.length) throw new Error("der: overrun");
  return { cls, cons, tag, start: i, end };
}
function kids(b, node) {
  const out = [];
  for (let o = node.start; o < node.end;) { const n = tlv(b, o); out.push(n); o = n.end; }
  return out;
}
function intVal(b, n) {
  const len = n.end - n.start;
  if (len === 0) return 0;
  if (len > 6) return parseInt(b.subarray(n.start, n.end).toString("hex"), 16); // only big serials; not used for decisions
  let v = 0;
  for (let i = n.start; i < n.end; i++) v = v * 256 + b[i];
  if (b[n.start] & 0x80) v -= Math.pow(256, len);
  return v;
}
function oidStr(b, n) {
  const bytes = b.subarray(n.start, n.end);
  const parts = [Math.floor(bytes[0] / 40), bytes[0] % 40];
  let v = 0;
  for (let i = 1; i < bytes.length; i++) { v = v * 128 + (bytes[i] & 0x7f); if (!(bytes[i] & 0x80)) { parts.push(v); v = 0; } }
  return parts.join(".");
}
const hex = (buf) => Buffer.from(buf).toString("hex");

/** The value (OCTET STRING contents) of a certificate extension, or null. */
function certExtension(der, oid) {
  const cert = tlv(der, 0);
  const tbs = kids(der, cert)[0];
  for (const f of kids(der, tbs)) {
    if (f.cls !== 2 || f.tag !== 3) continue;
    const seq = kids(der, f)[0];
    for (const ext of kids(der, seq)) {
      const parts = kids(der, ext);
      if (parts.length >= 2 && oidStr(der, parts[0]) === oid) {
        const val = parts[parts.length - 1];
        return der.subarray(val.start, val.end);
      }
    }
  }
  return null;
}

function appId(b) {
  const top = tlv(b, 0);
  const [pkgs, sigs] = kids(b, top);
  const packages = pkgs ? kids(b, pkgs).map((pi) => {
    const [n, v] = kids(b, pi);
    return { name: b.subarray(n.start, n.end).toString("utf8"), version: v ? intVal(b, v) : 0 };
  }) : [];
  const digests = sigs ? kids(b, sigs).map((d) => hex(b.subarray(d.start, d.end))) : [];
  return { packages, digests };
}

function authList(b, node) {
  const res = {};
  for (const e of kids(b, node)) {
    if (e.cls !== 2) continue;
    const inner = kids(b, e)[0];
    if (!inner) continue;
    switch (e.tag) {
      case 1: res.purpose = kids(b, inner).map((x) => intVal(b, x)); break;
      case 2: res.algorithm = intVal(b, inner); break;
      case 3: res.keySize = intVal(b, inner); break;
      case 10: res.ecCurve = intVal(b, inner); break;
      case 701: res.created = intVal(b, inner); break;
      case 702: res.origin = intVal(b, inner); break;
      case 704: {
        const r = kids(b, inner);
        res.rot = { locked: r[1] ? b[r[1].start] !== 0 : false, boot: r[2] ? intVal(b, r[2]) : 3 };
        break;
      }
      case 705: res.os = intVal(b, inner); break;
      case 706: res.patch = intVal(b, inner); break;
      case 709: try { res.app = appId(b.subarray(inner.start, inner.end)); } catch (e) { res.app = null; } break;
      default: break;
    }
  }
  return res;
}

/** KeyDescription from the attestation extension. */
function parseKeyDescription(b) {
  const top = tlv(b, 0);
  const f = kids(b, top);
  return {
    version: intVal(b, f[0]),
    level: intVal(b, f[1]), // 0 software, 1 trusted environment, 2 StrongBox
    kmVersion: intVal(b, f[2]),
    kmLevel: intVal(b, f[3]),
    challenge: hex(b.subarray(f[4].start, f[4].end)),
    sw: authList(b, f[6]),
    hw: authList(b, f[7]),
  };
}

/* ───────── Google's revocation list (cached) ───────── */
let revCache = { at: 0, entries: {} };
async function revocations() {
  if (Date.now() - revCache.at < 6 * 3600e3) return revCache.entries;
  try {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 5000);
    const r = await fetch(STATUS_URL, { signal: ctl.signal });
    clearTimeout(t);
    if (r.ok) {
      const j = await r.json();
      revCache = { at: Date.now(), entries: (j && j.entries) || {} };
    } else revCache.at = Date.now() - 5.5 * 3600e3; // try again in half an hour
  } catch (e) {
    revCache.at = Date.now() - 5.5 * 3600e3;
  }
  return revCache.entries;
}

const sha256hex = (buf) => crypto.createHash("sha256").update(buf).digest("hex");

/**
 * Verifies an attestation chain (base64 DER, leaf first).
 * opt: { sigs: [official signing-certificate SHA-256], roots, status, challenge }
 * Returns { ok, trusted, why, kid, spki, level, pkg, sigs, locked, boot, os, patch, created, ... }.
 *   ok      = a hardware key made by this app (and its official signature, when one is set)
 *   trusted = ok, and the phone's software is locked and verified (no unlocked bootloader)
 */
async function verifyChain(chainB64, opt = {}) {
  const fail = (why, info = {}) => ({ ok: false, trusted: false, why, ...info });
  try {
    if (!Array.isArray(chainB64) || chainB64.length < 2 || chainB64.length > 10) return fail("chain");
    const ders = chainB64.map((s) => Buffer.from(String(s), "base64"));
    const certs = ders.map((d) => new crypto.X509Certificate(d));
    for (let i = 0; i < certs.length - 1; i++) {
      if (!certs[i].verify(certs[i + 1].publicKey)) return fail("chain");
    }
    const root = certs[certs.length - 1];
    const rootSpki = root.publicKey.export({ type: "spki", format: "der" }).toString("base64");
    if (!(opt.roots || GOOGLE_ROOTS).includes(rootSpki) || !root.verify(root.publicKey)) return fail("root");
    const status = opt.status || (await revocations());
    for (const c of certs) {
      const sn = c.serialNumber.toLowerCase().replace(/^0+/, "");
      const e = status[sn];
      if (e && (e.status === "REVOKED" || e.status === "SUSPENDED")) return fail("revoked");
    }
    const ext = certExtension(ders[0], OID_KEY_DESCRIPTION);
    if (!ext) return fail("noattest");
    const kd = parseKeyDescription(ext);
    const spki = certs[0].publicKey.export({ type: "spki", format: "der" });
    const app = kd.sw.app || kd.hw.app || { packages: [], digests: [] };
    const rot = kd.hw.rot || kd.sw.rot || null;
    const info = {
      kid: sha256hex(spki).slice(0, 20), spki: spki.toString("base64"),
      level: kd.level, kmLevel: kd.kmLevel, version: kd.version, challenge: kd.challenge,
      pkg: (app.packages[0] || {}).name || "", appVer: (app.packages[0] || {}).version || 0, sigs: app.digests,
      locked: rot ? !!rot.locked : null, boot: rot ? rot.boot : null,
      os: kd.hw.os || kd.sw.os || 0, patch: kd.hw.patch || kd.sw.patch || 0,
      created: kd.sw.created || kd.hw.created || 0,
    };
    const alg = kd.hw.algorithm != null ? kd.hw.algorithm : kd.sw.algorithm;
    if (opt.challenge && kd.challenge !== opt.challenge) return fail("challenge", info);
    if (info.pkg !== PKG) return fail("package", info);
    if (!(kd.level >= 1)) return fail("software", info);
    if (alg != null && alg !== 3) return fail("algorithm", info);
    if (opt.sigs && opt.sigs.length && !info.sigs.some((s) => opt.sigs.includes(s))) return fail("signature", info);
    const trusted = !!(rot && rot.locked && rot.boot === 0);
    return { ok: true, trusted, why: trusted ? "" : "unlocked", ...info };
  } catch (e) {
    return fail("parse");
  }
}

/** Checks a signed round { p: payload text, s: base64 signature } with a registered key. */
function verifyRound(sg, key) {
  if (!sg || typeof sg.p !== "string" || typeof sg.s !== "string" || sg.p.length > 24000 || sg.s.length > 200) return { ok: false, why: "nosig" };
  if (!key || !key.spki) return { ok: false, why: "nokey" };
  let good = false;
  try {
    good = crypto.verify("sha256", Buffer.from(sg.p, "utf8"), { key: Buffer.from(key.spki, "base64"), format: "der", type: "spki" }, Buffer.from(sg.s, "base64"));
  } catch (e) { good = false; }
  if (!good) return { ok: false, why: "badsig" };
  let payload = null;
  try { payload = JSON.parse(sg.p); } catch (e) { return { ok: false, why: "badsig" }; }
  if (!payload || payload.kid !== key.kid || !payload.r || typeof payload.r !== "object") return { ok: false, why: "badsig" };
  return { ok: true, payload };
}

module.exports = { verifyChain, verifyRound, parseKeyDescription, certExtension, revocations, GOOGLE_ROOTS, PKG, OID_KEY_DESCRIPTION, _setRevocations: (e) => { revCache = { at: Date.now(), entries: e || {} }; } };
