/**
 * functions/arena.js — Unscripted Arena (speaking games in the Android app)
 * ============================================================
 * The games run entirely on the phone. These functions only handle the
 * optional account (email + 6-digit code), saving XP, weekly leagues and the
 * daily Mic Drop board. Nothing here is used by the website.
 *
 *   arenaStart  — emails a 6-digit sign-in code (rate limited)
 *   arenaVerify — checks the code, creates/loads the player, returns a token
 *   arenaSync   — adds new rounds (deduplicated, XP capped, timing checked),
 *                 settles last week's league, and returns the league + boards
 *   arenaPrizeReport — club admins: this week's top players with their
 *                 fair-play numbers (Prize check in the admin dashboard)
 *   arenaPrizeMark   — club admins: prize week on/off, verify or disqualify
 *   arenaPeople — signed-in players: search members by name and see their
 *                 safe stats (level, league, streak, skills, badges, words);
 *                 never their email or rounds. Anyone can hide themselves.
 *
 * Prize weeks: when an admin turns them on, league XP only comes from rounds
 * that pass the fair-play checks the app runs on the phone (camera sees the
 * player's lips move with the voice, speech pack finds real sentences). These
 * stop recordings, AI voices and random words, but the app's code is public, so
 * a determined programmer could fake what it reports: the club should watch the
 * top players play one round live before giving prizes.
 *
 * Collections (server-only; the security rules deny all client access
 * because nothing in firestore.rules matches them):
 *   arenaOtps/{emailId}      pending code (hashed), expiry, tries
 *   arenaRate/{key}          send counters (per IP, per day)
 *   arenaPlayers/{emailId}   player: name, avatar, XP, tier, week, group
 *   arenaSessions/{sha256}   sign-in tokens (only the hash is stored)
 *   arenaWeeks/{week_tier}   which league group is filling up
 *   arenaGroups/{week_tier_n} up to 30 players' weekly XP
 *   arenaBoards/topSigned    all-time top 20 (XP from signed rounds only)
 *   arenaMicdrop/{day}       that day's Mic Drop top 20
 *   arenaRounds/{week_pid}   a player's rounds that week, with fair-play numbers
 *   arenaConfig/prize        prize week on/off (set by admins)
 *   arenaPrize/{week}        admins' verify / disqualify marks for that week
 *   arenaPub/{pub}           public id -> player (so profiles never show the email hash)
 *
 * Email is sent from the club's Gmail with an app password, stored as two
 * secrets in Google Secret Manager (never in the code):
 *   firebase functions:secrets:set ARENA_MAIL_USER   (the Gmail address)
 *   firebase functions:secrets:set ARENA_MAIL_PASS   (the 16-letter app password)
 * ============================================================
 */

const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { defineSecret } = require("firebase-functions/params");
const admin = require("firebase-admin");
const crypto = require("crypto");
const ATTEST = require("./attest");
const CONTEST = require("./contest");

const MAIL_USER = defineSecret("ARENA_MAIL_USER");
const MAIL_PASS = defineSecret("ARENA_MAIL_PASS");

const db = () => admin.firestore();

const GAMES = ["audience", "flight", "pause", "mines", "racer", "hotseat", "forge"];
const AVATARS = ["🦊", "🐼", "🦁", "🐯", "🐸", "🐙", "🦉", "🐧", "🦄", "🐨", "🐵", "🐺", "🐻", "🐰", "🦖", "🐬", "🙂"];
const TIER_NAMES = ["Bronze", "Silver", "Gold", "Sapphire", "Ruby", "Diamond"];
const GROUP_SIZE = 30;
const MAX_ROUND_XP = 180; // 150 per round + a 30 XP quest chest
const MAX_DAY_XP = 1500;
const MAX_GUEST_XP = 3000; // XP earned before signing up that we accept
const CODE_TTL_MS = 10 * 60 * 1000;
const MAX_ROUNDS_HOUR = 40; // a round takes at least a minute with its screens
const PRIZE_DAY_CAP = 800; // league XP a day in prize weeks (admins can change it)
const LOG_MAX = 500; // rounds kept per player per week for Prize check
const DAY_MS = 864e5;
// The public XP leaderboard: XP from signed rounds only (a new list; the old one counted every round).
const TOP_BOARD = "arenaBoards/topSigned";
const MODES = ["free", "journey", "workout", "micdrop", "drill", "boss"];
const MAX_KEYS = 6; // contest signing keys kept per player (phones, reinstalls)
const IST_MS = 5.5 * 3600e3;

/* ───────────────────────── small helpers ───────────────────────── */

const sha = (s) => crypto.createHash("sha256").update(String(s)).digest("hex");
const SKILL_KEYS = ["fluency", "pace", "pauses", "variety", "projection", "presence", "vocabulary", "impromptu"];
/** Lowercase name prefixes (2-12 letters of each word) for searching by name. */
function nameKeys(name) {
  const words = String(name || "").toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^\p{L}\p{N}]+/gu, " ").split(" ").filter(Boolean);
  const keys = new Set();
  for (const w of words.slice(0, 5)) for (let n = 2; n <= Math.min(12, w.length); n++) keys.add(w.slice(0, n));
  return [...keys];
}
const newPub = () => crypto.randomBytes(9).toString("base64url");
/** The safe stats a player's app sends for their public profile, checked and clamped. */
function cleanCard(c, old) {
  if (!c || typeof c !== "object") return old || null;
  const out = {
    streak: clampInt(c.streak, 0, 3650), bestStreak: clampInt(c.bestStreak, 0, 3650),
    rounds: clampInt(c.rounds, 0, 1e6), mins: clampInt(c.mins, 0, 1e6), words: clampInt(c.words, 0, 1000),
    badges: (Array.isArray(c.badges) ? c.badges : []).filter((b) => typeof b === "string" && /^[a-z0-9_-]{1,24}$/.test(b)).slice(0, 60),
    rare: (Array.isArray(c.rare) ? c.rare : []).filter((w) => typeof w === "string" && /^[a-z][a-z' -]{0,23}$/i.test(w)).slice(0, 8),
    fav: GAMES.includes(c.fav) ? c.fav : "",
    skills: {}, best: {},
  };
  for (const k of SKILL_KEYS) if (c.skills && c.skills[k] != null) out.skills[k] = clampInt(c.skills[k], 400, 2400);
  for (const g of GAMES) if (c.best && c.best[g] != null) out.best[g] = clampInt(c.best[g], 0, 100000);
  return out;
}
const emailId = (email) => sha("arena:" + email).slice(0, 32);
const codeHash = (id, code) => sha(`arena-code:${id}:${code}`);
const dayNum = (ms) => Math.floor((ms + IST_MS) / DAY_MS);
const dayKey = (ms) => new Date(ms + IST_MS).toISOString().slice(0, 10);
const mondayOf = (ms) => { const d = dayNum(ms); return d - ((d + 3) % 7); };
const weekKey = (ms) => "w" + mondayOf(ms);
const weekEndsMs = (ms) => (mondayOf(ms) + 7) * DAY_MS - IST_MS;
const micdropNum = (ms) => dayNum(ms) - 20785;

function clampInt(v, lo, hi) {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : lo;
}

function levelFromXp(xp) {
  let lvl = 1;
  let left = xp;
  let need = 80;
  while (left >= need && lvl < 60) { left -= need; lvl++; need = 80 + (lvl - 1) * 35; }
  return lvl;
}

function normEmail(v) {
  const e = String(v || "").trim().toLowerCase();
  if (e.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e)) return "";
  return e;
}

function cleanName(v) {
  let s = String(v || "")
    .replace(/<[^>]*>/g, "")
    .replace(/[\u0000-\u001f\u007f<>]/g, "")
    .replace(/https?:\/\/\S*|www\.\S*|\S+@\S+/gi, "")
    .replace(/\s+/g, " ")
    .trim();
  s = Array.from(s).slice(0, 30).join("");
  return s.length >= 2 ? s : "";
}

const cleanAvatar = (a) => (AVATARS.includes(a) ? a : "🙂");
const cleanGrid = (g) => Array.from(String(g || "")).filter((c) => ["🟩", "🟨", "🟥"].includes(c)).slice(0, 5).join("");

function safeEqual(a, b) {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

function clientIp(raw) {
  const fwd = raw && raw.headers && raw.headers["x-forwarded-for"];
  return String((fwd && fwd.split(",")[0]) || (raw && raw.ip) || "unknown").trim();
}

function publicPlayer(id, p) {
  return { id, pub: p.pub || "", name: p.name || "", avatar: p.avatar || "🙂", club: !!p.club, xp: p.xp || 0, level: levelFromXp(p.xp || 0), tier: p.tier || 0, streak: p.streak || 0, hidden: !!p.hidden };
}

async function isClubEmail(email) {
  try {
    await admin.auth().getUserByEmail(email);
    return true; // members and admins sign in to the website with their email
  } catch (_) {
    return false;
  }
}

/* ───────────────────────── email ───────────────────────── */

let transport = null;
function mailer() {
  if (!transport) {
    const nodemailer = require("nodemailer");
    transport = nodemailer.createTransport({
      host: "smtp.gmail.com",
      port: 465,
      secure: true,
      auth: { user: MAIL_USER.value().trim(), pass: MAIL_PASS.value().replace(/\s+/g, "") },
    });
  }
  return transport;
}

async function sendCode(email, code) {
  const spaced = code.slice(0, 3) + " " + code.slice(3);
  await mailer().sendMail({
    from: `"Unscripted Arena" <${MAIL_USER.value().trim()}>`,
    to: email,
    subject: `${spaced} is your Unscripted Arena code`,
    text: `Your Unscripted Arena sign-in code is ${code}.\n\nIt works for 10 minutes. If you didn't ask for it, you can ignore this email.\n\n— Unscripted NITT`,
    html: `<div style="font-family:Arial,Helvetica,sans-serif;max-width:440px;margin:0 auto;padding:28px 24px;background:#0D0B14;border-radius:18px;color:#F6F1EA">
      <div style="font-size:13px;letter-spacing:.14em;font-weight:700;color:#FDE68A">UNSCRIPTED ARENA</div>
      <h1 style="font-size:22px;margin:14px 0 6px">Your sign-in code</h1>
      <p style="color:#B8B0C8;margin:0 0 18px;font-size:15px">Enter this in the app to save your progress and join the weekly leagues.</p>
      <div style="font-size:38px;font-weight:800;letter-spacing:.18em;background:#1E1830;border-radius:14px;padding:16px 0;text-align:center;color:#FF8A4C">${spaced}</div>
      <p style="color:#8E86A0;font-size:13px;margin:18px 0 0">The code works for 10 minutes. If you didn't ask for it, just ignore this email.</p>
      <p style="color:#8E86A0;font-size:13px;margin:14px 0 0">— Unscripted NITT</p></div>`,
  });
}

/* ───────────────────────── arenaStart ───────────────────────── */

exports.arenaStart = onCall({ secrets: [MAIL_USER, MAIL_PASS], cors: true, timeoutSeconds: 30 }, async (req) => {
  const email = normEmail(req.data && req.data.email);
  if (!email) throw new HttpsError("invalid-argument", "That email doesn't look right.");
  const id = emailId(email);
  const now = Date.now();
  const code = String(crypto.randomInt(0, 1000000)).padStart(6, "0");
  const otpRef = db().doc(`arenaOtps/${id}`);
  const ipRef = db().doc(`arenaRate/ip_${sha(clientIp(req.rawRequest)).slice(0, 24)}`);
  const dayRef = db().doc(`arenaRate/day_${dayKey(now)}`);

  const blocked = await db().runTransaction(async (tx) => {
    const [otp, ipd, day] = await Promise.all([tx.get(otpRef), tx.get(ipRef), tx.get(dayRef)]);
    const o = otp.exists ? otp.data() : {};
    if (o.sentAt && now - o.sentAt < 45000) return "Please wait a minute before asking for another code.";
    const sends = (o.sends || []).filter((t) => now - t < 3600e3);
    if (sends.length >= 5) return "Too many codes for this email. Try again in an hour.";
    const ipSends = ((ipd.exists && ipd.data().sends) || []).filter((t) => now - t < 3600e3);
    if (ipSends.length >= 15) return "Too many sign-ups from this network. Try again in an hour.";
    const count = (day.exists && day.data().count) || 0;
    if (count >= 400) return "Sign-ups are busy today. Please try again tomorrow.";
    tx.set(otpRef, { hash: codeHash(id, code), expires: now + CODE_TTL_MS, attempts: 0, sentAt: now, sends: [...sends, now] });
    tx.set(ipRef, { sends: [...ipSends, now] });
    tx.set(dayRef, { count: count + 1 });
    return "";
  });
  if (blocked) throw new HttpsError("resource-exhausted", blocked);

  try {
    await sendCode(email, code);
  } catch (e) {
    console.error("arenaStart: email failed", e && (e.code || e.message));
    await otpRef.update({ sentAt: 0 }).catch(() => {}); // let them retry straight away
    throw new HttpsError("unavailable", "Couldn't send the email right now. Please try again in a minute.");
  }
  return { ok: true };
});

/* ───────────────────────── arenaVerify ───────────────────────── */

exports.arenaVerify = onCall({ cors: true, timeoutSeconds: 30 }, async (req) => {
  const d = req.data || {};
  const email = normEmail(d.email);
  const code = String(d.code || "").replace(/\D/g, "");
  if (!email || code.length !== 6) throw new HttpsError("invalid-argument", "Enter the 6-digit code from the email.");
  const id = emailId(email);
  const now = Date.now();
  const otpRef = db().doc(`arenaOtps/${id}`);

  // Wrong tries must be saved, so the transaction returns instead of throwing.
  const check = await db().runTransaction(async (tx) => {
    const snap = await tx.get(otpRef);
    if (!snap.exists) return { err: "expired" };
    const o = snap.data();
    const tries = o.attempts || 0;
    if (!o.hash || now > (o.expires || 0)) { tx.delete(otpRef); return { err: "expired" }; }
    if (tries >= 5) { tx.delete(otpRef); return { err: "locked" }; }
    if (!safeEqual(o.hash, codeHash(id, code))) {
      if (tries + 1 >= 5) tx.delete(otpRef); else tx.update(otpRef, { attempts: tries + 1 });
      return { err: "wrong", left: 4 - tries };
    }
    tx.delete(otpRef);
    return { ok: true };
  });
  if (check.err === "expired") throw new HttpsError("deadline-exceeded", "That code has expired. Ask for a new one.");
  if (check.err === "locked") throw new HttpsError("resource-exhausted", "Too many wrong tries. Ask for a new code.");
  if (check.err === "wrong") {
    throw new HttpsError("permission-denied", check.left > 0
      ? `That code isn't right — ${check.left} ${check.left === 1 ? "try" : "tries"} left.`
      : "That code isn't right. Ask for a new one.");
  }

  const club = await isClubEmail(email);
  const name = cleanName(d.name);
  const avatar = cleanAvatar(d.avatar);
  const guest = d.guest || {};
  const pref = db().doc(`arenaPlayers/${id}`);
  const player = await db().runTransaction(async (tx) => {
    const s = await tx.get(pref);
    if (s.exists) {
      const p = s.data();
      const upd = { club, lastSeen: now };
      if (name) { upd.name = name; upd.keys = nameKeys(name); }
      if (d.avatar && AVATARS.includes(d.avatar)) upd.avatar = avatar;
      if (!p.pub) { upd.pub = newPub(); upd.keys = nameKeys(upd.name || p.name); tx.set(db().doc(`arenaPub/${upd.pub}`), { pid: id }); }
      tx.update(pref, upd);
      return { ...p, ...upd };
    }
    const pub = newPub();
    const p = {
      email, name: name || "Speaker", avatar, club,
      xp: clampInt(guest.xp, 0, MAX_GUEST_XP), streak: clampInt(guest.streak, 0, 3650), rounds: 0,
      tier: 0, week: "", group: "", weekXp: 0, day: "", dayXp: 0, rids: [], lastResult: "",
      createdAt: now, lastSeen: now, pub, keys: nameKeys(name || "Speaker"),
    };
    tx.set(pref, p);
    tx.set(db().doc(`arenaPub/${pub}`), { pid: id });
    return p;
  });

  const token = crypto.randomBytes(32).toString("base64url");
  await db().doc(`arenaSessions/${sha(token)}`).set({ pid: id, createdAt: now });
  return { token, player: publicPlayer(id, player) };
});

/* ───────────────────────── fair play ───────────────────────── */

/**
 * Prize weeks: does a round count for the league? Same rules as the app
 * (arena/judge.js, fair()). 'no' = not counted; 'rv' = counted, noted for
 * the admins; 'ok' = counted.
 */
function fairness(r) {
  if (!r) return { ok: "no", why: "old" };
  if (r.game === "forge") return r.fv === 1 ? { ok: "ok" } : { ok: "no", why: "forge" };
  if (r.cam == null) return { ok: "no", why: "old" };
  if (!r.cam) return { ok: "no", why: "camera" };
  if (Number(r.fc) < 0.4) return { ok: "no", why: "face" };
  if (r.lv === "fail") return { ok: "no", why: "lips" };
  if (r.cv === "random" || r.cv === "offscript") return { ok: "no", why: "content" };
  if (!r.asr) return { ok: "no", why: "pack" };
  const notes = [];
  if (r.lv === "weak" || r.lv === "none" || r.lv === "short") notes.push("lips");
  if ((Number(r.ai) || 0) >= 2) notes.push("ai");
  if (Number(r.lk) > 0.5) notes.push("looking");
  if (r.cv === "offtopic" || r.cv === "unclear" || r.cv === "none") notes.push("content");
  return notes.length ? { ok: "rv", why: notes.join(",") } : { ok: "ok" };
}

const num = (v, lo, hi, dp = 2) => {
  const n = Number(v);
  if (!Number.isFinite(n)) return -1;
  const m = Math.pow(10, dp);
  return Math.round(Math.min(hi, Math.max(lo, n)) * m) / m;
};
const word = (v, allowed) => (allowed.includes(v) ? v : "");
const CV = ["great", "good", "thin", "offtopic", "unclear", "random", "short", "onscript", "mixed", "offscript", "none", "na"];
const LV = ["ok", "weak", "fail", "none", "short", "na"];

/** The compact line kept for Prize check. */
function logLine(r, x, lx, flag, f) {
  return {
    at: Number(r.at), g: r.game, m: String(r.mode || "free").slice(0, 10), x, lx,
    s: clampInt(r.secs, 0, 3600), sp: clampInt(r.speakSec, 0, 3600), st: clampInt(r.stars, 0, 3),
    cv: word(r.cv, CV), cs: clampInt(r.cs, -1, 100), cam: r.cam == null ? -1 : (r.cam ? 1 : 0),
    fc: num(r.fc, -1, 1), lv: word(r.lv, LV), ls: num(r.ls, -1, 1), lk: num(r.lk, -1, 1),
    ai: clampInt(r.ai, 0, 20), asr: r.asr ? 1 : 0, fv: r.fv == null ? -1 : clampInt(r.fv, 0, 1),
    ok: f ? f.ok : "-", why: f ? String(f.why || "") : "", f: flag,
  };
}

let prizeCache = null;
let prizeCacheAt = 0;
/** Prize week settings (cached for 20 s per server instance). */
async function prizeConfig() {
  const now = Date.now();
  if (prizeCache && now - prizeCacheAt < 20000) return prizeCache;
  const s = await db().doc("arenaConfig/prize").get();
  prizeCache = s.exists ? { on: !!s.data().on, since: s.data().since || 0, dayCap: s.data().dayCap || PRIZE_DAY_CAP } : { on: false, since: 0, dayCap: PRIZE_DAY_CAP };
  prizeCacheAt = now;
  return prizeCache;
}

/* ───────────────────────── arenaSync ───────────────────────── */

/** League result for one player from a finished (frozen) week's group. */
function settle(groupData, pid, tier) {
  const m = (groupData && groupData.m) || {};
  if (m[pid] && m[pid].dq) return { tier, text: "The club removed your result from last week's prize league." };
  const rows = Object.entries(m).filter(([, v]) => !v.dq).map(([k, v]) => ({ k, x: v.x || 0, n: v.n || "" }))
    .sort((a, b) => b.x - a.x || a.n.localeCompare(b.n));
  const rank = rows.findIndex((r) => r.k === pid) + 1;
  if (!rank) return { tier, text: "" };
  const size = rows.length;
  const me = rows[rank - 1];
  const zones = zonesFor(size);
  let next = tier;
  if (rank <= zones.up && me.x >= (size >= 10 ? 1 : 60)) next = Math.min(TIER_NAMES.length - 1, tier + 1);
  else if (zones.down && rank > size - zones.down) next = Math.max(0, tier - 1);
  const text = next > tier
    ? `You finished #${rank} last week and moved up to ${TIER_NAMES[next]}! 🎉`
    : next < tier
      ? `You finished #${rank} last week and dropped to ${TIER_NAMES[next]}. Bounce back this week!`
      : `You finished #${rank} last week and stayed in ${TIER_NAMES[tier]}.`;
  return { tier: next, text };
}

/** Promotion/demotion zone sizes for a group of this size (30 players: top 7 up, bottom 5 down). */
function zonesFor(size) {
  if (size < 10) return { up: Math.min(3, size), down: 0 };
  return { up: Math.max(3, Math.round(size * 0.24)), down: Math.max(1, Math.round(size * 0.17)) };
}

/* ───────────────────────── contest settings (admin) ───────────────────────── */
const CONTEST_DEFAULT = { title: "Trial contest going on", body: "", on: true };
let cfgMem = { at: 0, contest: CONTEST_DEFAULT, app: { sigs: [] } };
async function contestSettings(fresh) {
  if (!fresh && Date.now() - cfgMem.at < 60e3) return cfgMem;
  const [c, a] = await Promise.all([db().doc("arenaConfig/contest").get(), db().doc("arenaConfig/app").get()]);
  cfgMem = {
    at: Date.now(),
    contest: c.exists ? { title: String(c.data().title || ""), body: String(c.data().body || ""), on: c.data().on !== false } : CONTEST_DEFAULT,
    app: { sigs: a.exists && Array.isArray(a.data().sigs) ? a.data().sigs.filter((x) => /^[0-9a-f]{64}$/.test(x)) : [] },
  };
  return cfgMem;
}
/** What a registered key is worth now (the official app signature can be set later). */
function keyStatus(k, pinned) {
  if (!k) return null;
  if (!k.okc) return { ok: false, trusted: false, why: k.why || "parse" };
  if (pinned && pinned.length && !(k.sigs || []).some((x) => pinned.includes(x))) return { ok: false, trusted: false, why: "signature" };
  return { ok: true, trusted: !!k.tr, why: k.tr ? "" : "unlocked" };
}
const hexId = (v, n = 24) => (typeof v === "string" && /^[0-9a-f]{8,64}$/.test(v) ? v.slice(0, n) : "");

/** Contest standings for everyone (recomputed at most every 10 minutes). */
let boardMem = { at: 0, data: null };
async function contestStandings(force = false) {
  const now = Date.now();
  if (!force && boardMem.data && now - boardMem.at < 3 * 60e3) return boardMem.data;
  const ref = db().doc("arenaBoards/contest");
  if (!force) {
    const s = await ref.get();
    if (s.exists && now - (s.data().at || 0) < 10 * 60e3) { boardMem = { at: now, data: s.data() }; return s.data(); }
  }
  const [qs, cfg] = await Promise.all([db().collection("arenaPlayers").where("cq", ">", 0).get(), contestSettings()]);
  const players = [];
  qs.forEach((doc) => {
    const p = doc.data();
    if (p.hideBoard || p.dq) return;
    // Only players with a trusted key from the official app (this also drops rounds a changed
    // app got counted before an admin set the official signature).
    if (trustLabel(p, cfg.app.sigs) !== "trusted") return;
    players.push({ pid: doc.id, name: p.name, avatar: p.avatar, club: p.club, pub: p.pub, cb: p.cb, cr: p.cr, cq: p.cq });
  });
  const { rows, refs } = CONTEST.contestBoard(players);
  const data = {
    at: now, total: rows.length, refs,
    list: rows.slice(0, 50).map((r) => ({ p: r.pid, n: r.name, a: r.avatar, c: r.club, u: r.pub, s: r.pts, g: r.games })),
    ranks: Object.fromEntries(rows.map((r) => [r.pid, [r.rank, r.pts, r.games]])),
  };
  await ref.set(data).catch((e) => console.error("contest board", e && e.message));
  boardMem = { at: now, data };
  return data;
}

exports.arenaSync = onCall({ cors: true, timeoutSeconds: 30 }, async (req) => {
  const d = req.data || {};
  const token = typeof d.token === "string" ? d.token : "";
  if (token.length < 20 || token.length > 100) throw new HttpsError("unauthenticated", "Please sign in again.");
  const ss = await db().doc(`arenaSessions/${sha(token)}`).get();
  if (!ss.exists) throw new HttpsError("unauthenticated", "Please sign in again.");
  const pid = ss.data().pid;
  const now = Date.now();
  const week = weekKey(now);
  const today = dayKey(now);
  const yesterday = dayKey(now - DAY_MS);
  const pref = db().doc(`arenaPlayers/${pid}`);
  const logRef = db().doc(`arenaRounds/${week}_${pid}`);
  const prof = d.profile || {};
  const prize = await prizeConfig();
  const cfg = await contestSettings();

  // Contest key: the phone sends its attestation chain until the server has it for this account.
  let reg = null;
  const tr = d.trust;
  if (tr && typeof tr === "object" && Array.isArray(tr.chain) && /^[0-9a-f]{20}$/.test(String(tr.kid || ""))) {
    const vr = await ATTEST.verifyChain(tr.chain.slice(0, 10), {});
    let okc = !!vr.ok, why = vr.why || "";
    if (vr.kid && vr.kid !== tr.kid) { okc = false; why = "kid"; }
    if (okc && tr.chal && vr.challenge && vr.challenge !== String(tr.chal)) { okc = false; why = "challenge"; }
    reg = {
      kid: tr.kid,
      rec: {
        spki: vr.spki || "", okc, tr: okc && !!vr.trusted, why: okc && !vr.trusted ? "unlocked" : why,
        lvl: vr.level == null ? -1 : vr.level, lk: vr.locked == null ? null : !!vr.locked, bt: vr.boot == null ? -1 : vr.boot,
        sigs: (vr.sigs || []).slice(0, 4), pkg: String(vr.pkg || "").slice(0, 60), patch: vr.patch || 0, os: vr.os || 0, cr: vr.created || 0,
        dev: hexId(tr.dev), model: String(tr.model || "").slice(0, 40), sdk: clampInt(tr.sdk, 0, 99), at: now,
      },
    };
  }

  const res = await db().runTransaction(async (tx) => {
    const [ps, ls] = await Promise.all([tx.get(pref), tx.get(logRef)]);
    if (!ps.exists) return { gone: true };
    const p = ps.data();
    let tier = p.tier || 0;
    let group = p.group || "";
    let weekXp = p.weekXp || 0;
    let lastResult = p.lastResult || "";
    let resultWeek = p.resultWeek || "";

    // 1. Last week is over: settle it from its (now frozen) group.
    if (p.week && p.week !== week) {
      if (group) {
        const gs = await tx.get(db().doc(`arenaGroups/${group}`));
        const r = settle(gs.exists ? gs.data() : null, pid, tier);
        tier = r.tier;
        if (r.text) { lastResult = r.text; resultWeek = week; }
      }
      group = "";
      weekXp = 0;
    }

    // 2. New rounds: each counted once, XP capped per round and per day, and the
    //    timing must be possible (rounds can't overlap; at most 40 an hour; a
    //    short round can't earn much). In prize weeks the league only counts
    //    rounds that pass the fair-play checks.
    const seen = new Set(p.rids || []);
    const fresh = [];
    // contest state
    const dk = { ...(p.dk || {}) };
    if (reg) {
      dk[reg.kid] = reg.rec;
      const ks = Object.entries(dk).sort((a, b) => (b[1].at || 0) - (a[1].at || 0));
      for (const [k] of ks.slice(MAX_KEYS)) delete dk[k];
    }
    const ctrs = { ...(p.ctrs || {}) };
    const clks = { ...(p.clks || {}) };
    const devSet = new Set(Array.isArray(p.devs) ? p.devs : []);
    if (reg && reg.rec.dev) devSet.add(reg.rec.dev);
    const cb = { ...(p.cb || {}) };
    const cr = Array.isArray(p.cr) ? p.cr.slice(-30) : [];
    let cq = p.cq || 0;
    const days = { ...(p.days || {}) };
    const hours = Array.isArray(p.hours) && p.hours.length === 24 ? p.hours.slice() : new Array(24).fill(0);
    const wdays = Array.isArray(p.wdays) && p.wdays.length === 7 ? p.wdays.slice() : new Array(7).fill(0);
    const gmix = { ...(p.gmix || {}) };
    const nq = { ...(p.nq || {}) };
    let aiN = p.aiN || 0;
    let ver = p.ver || "";
    const qual = {};
    const logDocs = [];
    let dayXp = p.day === today ? (p.dayXp || 0) : 0;
    let lday = p.lday === today ? (p.ldayXp || 0) : 0;
    let gained = 0;
    let leagueGain = 0;
    let rounds = 0;
    let micdrop = null;
    let sxpGain = 0; // XP from rounds signed by a trusted phone running the official app
    const spans = (Array.isArray(p.spans) ? p.spans : []).slice(-80);
    const logs = [];
    const list = (Array.isArray(d.rounds) ? d.rounds : []).slice(0, 50)
      .filter((r) => r && typeof r === "object")
      .sort((a, b) => (Number(a.at) || 0) - (Number(b.at) || 0));
    for (const r of list) {
      if (typeof r.rid !== "string" || !/^[a-z0-9]{8,40}$/.test(r.rid) || seen.has(r.rid)) continue;
      seen.add(r.rid);
      fresh.push(r.rid);
      const at = Number(r.at);
      if (!GAMES.includes(r.game) || !(at > now - 14 * DAY_MS && at < now + 10 * 60e3)) continue;
      const secs = r.secs == null ? 30 : clampInt(r.secs, 0, 3600);
      const endS = Math.round(at / 1000);
      const startS = endS - secs;
      let xp = clampInt(r.xp, 0, MAX_ROUND_XP);
      let flag = "";
      const cap = Math.min(MAX_ROUND_XP, 45 + 4 * secs);
      if (secs < 8) { xp = Math.min(xp, 10); flag = "short"; } else if (xp > cap) { xp = cap; flag = "cap"; }
      if (spans.some(([s0, e0]) => startS < e0 - 5 && endS > s0 + 5)) { xp = 0; flag = "overlap"; } else {
        if (spans.filter(([, e0]) => e0 > endS - 3600 && e0 <= endS).length >= MAX_ROUNDS_HOUR) { xp = 0; flag = "rate"; }
        spans.push([startS, endS]);
      }
      const add = Math.min(xp, Math.max(0, MAX_DAY_XP - dayXp));
      dayXp += add;
      gained += add;
      rounds++;
      let ladd = add;
      let f = null;
      if (prize.on && at >= (prize.since || 0)) {
        f = fairness(r);
        ladd = f.ok === "no" ? 0 : Math.min(add, Math.max(0, (prize.dayCap || PRIZE_DAY_CAP) - lday));
        lday += ladd;
      }
      leagueGain += ladd;
      logs.push(logLine(r, add, ladd, flag, f));

      // ── contest: signed by this phone's key, and does it qualify? ──
      let sig = "none", pl = null, rc = r;
      const kidR = r.sg && typeof r.sg.k === "string" ? r.sg.k : "";
      const keyRec = kidR ? dk[kidR] : null;
      if (r.sg) {
        const v = ATTEST.verifyRound(r.sg, keyRec ? { ...keyRec, kid: kidR } : null);
        if (v.ok && v.payload.r.rid === r.rid) { sig = "ok"; pl = v.payload; rc = v.payload.r; } else sig = keyRec ? "bad" : "none";
      }
      const kst = keyStatus(keyRec, cfg.app.sigs);
      const j = CONTEST.judgeRound(rc, pl, kst, sig, { ctr: kidR && ctrs[kidR] != null ? ctrs[kidR] : null, clk: kidR ? clks[kidR] : null }, now);
      // A signed round belongs to the account that was signed in when it was played, so one
      // phone's round can't be counted for a second account as well.
      if (sig === "ok" && String(rc.acct || "") !== pid) { j.q = false; j.why.unshift("acct"); }
      // Public lists (XP leaderboard, Mic Drop) only use rounds a trusted phone signed for this
      // account, so scripted fake rounds can't put anyone there.
      const trustedRound = sig === "ok" && !!(kst && kst.ok && kst.trusted) && String(rc.acct || "") === pid;
      if (trustedRound) sxpGain += add;
      if (flag === "overlap" || flag === "rate") { j.q = false; j.why.push(flag); }
      if (sig === "ok") {
        ctrs[kidR] = Math.max(Number(ctrs[kidR]) || 0, Number(pl.ctr) || 0);
        clks[kidR] = { boot: Number(pl.boot) || 0, t1: Number(pl.t1) || 0, up1: Number(pl.up1) || 0 };
        if (hexId(pl.dev)) devSet.add(hexId(pl.dev));
        if (typeof pl.app === "string") ver = pl.app.slice(0, 20);
      }
      const dkey = dayKey(at), ist = new Date(at + IST_MS);
      const dd = Array.isArray(days[dkey]) ? days[dkey].slice() : [0, 0, 0];
      dd[0]++; dd[1] += secs; if (j.q) dd[2]++;
      days[dkey] = dd;
      hours[ist.getUTCHours()]++;
      wdays[ist.getUTCDay()]++;
      gmix[r.game] = (gmix[r.game] || 0) + 1;
      if (j.q) {
        const bk = `${rc.game}:${CONTEST.bucket(rc)}`;
        const sc = clampInt(rc.score, 0, 100000);
        if (!(cb[bk] >= sc)) cb[bk] = sc;
        cr.push([rc.game, CONTEST.bucket(rc), sc, at]);
        cq++;
      } else for (const w of j.why) nq[w] = (nq[w] || 0) + 1;
      if (j.notes.includes("ai")) aiN++;
      qual[r.rid] = { q: j.q, why: j.why.slice(0, 3) };
      const ev = pl && pl.ev ? pl.ev : {};
      const env = pl && pl.env ? pl.env : {};
      logDocs.push({ id: r.rid, data: {
        at, game: r.game, mode: word(String(rc.mode || "free"), MODES) || "free", diff: clampInt(rc.diff, 0, 3), boss: typeof rc.boss === "string" ? rc.boss.slice(0, 12) : "",
        node: typeof rc.node === "string" ? rc.node.slice(0, 12) : "", secs, psecs: j.secs, speakSec: clampInt(rc.speakSec, 0, 3600),
        stars: clampInt(rc.stars, 0, 3), s2: num(rc.s2, 0, 4), score: clampInt(rc.score, 0, 100000), xp: add, fillers: clampInt(rc.fillers, 0, 999),
        cv: word(rc.cv, CV), cs: num(rc.cs, -1, 100, 0), lv: word(rc.lv, LV), ls: num(rc.ls, -1, 1), fc: num(rc.fc, -1, 1), lk: num(rc.lk, -1, 1),
        cam: rc.cam ? 1 : 0, asr: rc.asr ? 1 : 0, ai: clampInt(rc.ai, 0, 99), fv: clampInt(rc.fv, 0, 9),
        q: j.q, why: j.why.slice(0, 8), notes: j.notes.slice(0, 6), sig, kid: kidR.slice(0, 20), flag,
        ctr: pl ? clampInt(pl.ctr, 0, 1e9) : 0, dev: pl ? hexId(pl.dev) : "",
        ev: { as: num(ev.as, 0, 9999, 1), vs: num(ev.vs, 0, 9999, 1), w: clampInt(ev.w, 0, 99999), ff: clampInt(ev.ff, 0, 99999), fs: clampInt(ev.fs, 0, 99999), mm: clampInt(ev.mm, 0, 99999), mr: num(ev.mr, -1, 1, 3) },
        env: { adb: env.adb ? 1 : 0, devopt: env.devopt ? 1 : 0, dbg: env.dbg ? 1 : 0, su: env.su ? 1 : 0, tk: env.tk ? 1 : 0, emu: env.emu ? 1 : 0 },
        t0: pl ? Number(pl.t0) || 0 : 0, t1: pl ? Number(pl.t1) || 0 : 0, app: pl && typeof pl.app === "string" ? pl.app.slice(0, 20) : "",
      } });
      if (trustedRound && r.mode === "micdrop" && (r.micdrop === today || r.micdrop === yesterday) && flag !== "overlap" && flag !== "rate") {
        const score = clampInt(r.score, 0, 1000);
        if (!micdrop || score > micdrop.s) micdrop = { day: r.micdrop, s: score, g: cleanGrid(r.grid) };
      }
    }
    spans.sort((a, b) => a[1] - b[1]);

    const name = cleanName(prof.name) || p.name || "Speaker";
    const avatar = prof.avatar && AVATARS.includes(prof.avatar) ? prof.avatar : (p.avatar || "🙂");
    // Public id for profiles and search (never the email hash).
    const pub = p.pub || newPub();
    const xp = (p.xp || 0) + gained;
    const level = levelFromXp(xp);

    // 3. Join this week's league with the first league XP of the week.
    let ptr = null;
    if (!group && leagueGain > 0) {
      const ptrRef = db().doc(`arenaWeeks/${week}_${tier}`);
      const ps2 = await tx.get(ptrRef);
      let n = ps2.exists ? ps2.data().n || 0 : 0;
      let count = ps2.exists ? ps2.data().count || 0 : 0;
      if (count >= GROUP_SIZE) { n += 1; count = 0; }
      group = `${week}_${tier}_${n}`;
      ptr = { ref: ptrRef, data: { week, tier, n, count: count + 1 } };
    }
    if (group) weekXp += leagueGain;

    // ---- writes (all reads are done) ----
    if (ptr) tx.set(ptr.ref, ptr.data);
    if (!p.pub) tx.set(db().doc(`arenaPub/${pub}`), { pid });
    if (group && (leagueGain > 0 || name !== p.name || avatar !== p.avatar || ptr || !p.pub)) {
      tx.set(db().doc(`arenaGroups/${group}`), { week, tier, m: { [pid]: { n: name, a: avatar, x: weekXp, l: level, c: !!p.club, u: pub } } }, { merge: true });
    }
    for (const ld of logDocs) tx.set(db().doc(`arenaLog/${pid}/r/${ld.id}`), ld.data);
    if (logs.length) {
      const old = ls.exists && Array.isArray(ls.data().list) ? ls.data().list : [];
      tx.set(logRef, { pid, week, list: [...old, ...logs].slice(-LOG_MAX), updatedAt: now });
    }
    // time spent in the Arena per day (the app sends today's and recent days' totals)
    const use = { ...(p.use || {}) };
    if (d.use && typeof d.use === "object") {
      for (const [k, v] of Object.entries(d.use).slice(0, 40)) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(k) || !Array.isArray(v)) continue;
        const old = Array.isArray(use[k]) ? use[k] : [0, 0];
        use[k] = [Math.max(old[0] || 0, clampInt(v[0], 0, 86400)), Math.max(old[1] || 0, clampInt(v[1], 0, 999))];
      }
    }
    const trimDays = (m, n) => Object.fromEntries(Object.entries(m).sort((a, b) => (a[0] < b[0] ? 1 : -1)).slice(0, n));
    const upd = {
      dk, ctrs, clks, devs: [...devSet].slice(-10), cb, cr: cr.slice(-30), cq, days: trimDays(days, 150), hours, wdays, gmix, nq, aiN, ver,
      use: trimDays(use, 150),
      name, avatar, xp, sxp: (p.sxp || 0) + sxpGain, tier, group, weekXp, lastResult, resultWeek,
      week: group ? week : "",
      day: today, dayXp, lday: today, ldayXp: lday, spans: spans.slice(-80), rounds: (p.rounds || 0) + rounds,
      streak: d.state && d.state.streak != null ? clampInt(d.state.streak, 0, 3650) : (p.streak || 0),
      rids: [...(p.rids || []), ...fresh].slice(-300),
      lastSeen: now,
      pub, keys: nameKeys(name), card: cleanCard(d.card, p.card || null),
    };
    tx.update(pref, upd);
    return { p: { ...p, ...upd }, gained, sxpGain, micdrop, renamed: name !== p.name || avatar !== p.avatar, qual, qGained: logDocs.some((x) => x.data.q) };
  });
  if (res.gone) throw new HttpsError("unauthenticated", "Please sign in again.");
  const p = res.p;
  const level = levelFromXp(p.xp);

  // 4. Boards (small top-20 lists in one document each).
  const entry = { p: pid, n: p.name, a: p.avatar, c: !!p.club, l: level, u: p.pub };
  const boardUpdates = [];
  if ((res.sxpGain > 0 || (res.renamed && p.sxp > 0)) && !p.hideBoard && !p.dq) {
    boardUpdates.push(upsertTop(db().doc(TOP_BOARD), { ...entry, x: p.sxp }, (r) => r.x));
  }
  if (res.micdrop) {
    boardUpdates.push(upsertTop(db().doc(`arenaMicdrop/${res.micdrop.day}`), { ...entry, s: res.micdrop.s, g: res.micdrop.g }, (r) => r.s, true));
  }
  await Promise.all(boardUpdates).catch((e) => console.error("arenaSync: boards", e && e.message));

  const [gs, top, md] = await Promise.all([
    p.group ? db().doc(`arenaGroups/${p.group}`).get() : null,
    db().doc(TOP_BOARD).get(),
    db().doc(`arenaMicdrop/${today}`).get(),
  ]);

  let standings = [];
  let rank = 0;
  let dq = false;
  if (gs && gs.exists) {
    const m = gs.data().m || {};
    dq = !!(m[pid] && m[pid].dq);
    standings = Object.entries(m)
      .filter(([, v]) => !v.dq) // disqualified by the club
      .map(([k, v]) => ({ name: v.n || "Speaker", avatar: v.a || "🙂", xp: v.x || 0, level: v.l || 1, club: !!v.c, me: k === pid, pub: v.u || null }))
      .sort((a, b) => b.xp - a.xp || a.name.localeCompare(b.name));
    rank = standings.findIndex((r) => r.me) + 1;
  }
  const zones = zonesFor(standings.length);
  const mark = (rows) => rows.map(({ p: id, ...r }) => ({ ...r, me: id === pid }));
  const board = await contestStandings(res.qGained && !(boardMem.data && boardMem.data.ranks && boardMem.data.ranks[pid])).catch((e) => { console.error("contest", e && e.message); return null; });
  const myRank = board && board.ranks && board.ranks[pid];
  const myKey = reg ? reg.rec : null;
  const ks = myKey ? keyStatus(myKey, cfg.app.sigs) : null;
  return {
    contest: {
      cfg: cfg.contest,
      me: { pts: myRank ? myRank[1] : 0, rank: myRank ? myRank[0] : 0, games: myRank ? myRank[2] : 0, q: p.cq || 0, hidden: !!p.hideBoard, dq: !!p.dq },
      total: board ? board.total || 0 : 0,
      top: board ? (board.list || []).slice(0, 20).map((r) => ({ name: r.n, avatar: r.a, club: !!r.c, pub: r.u || null, pts: r.s, games: r.g, me: r.p === pid })) : [],
    },
    trust: reg ? { kid: reg.kid, ok: !!(ks && ks.ok), trusted: !!(ks && ks.trusted), why: ks ? ks.why : reg.rec.why } : null,
    qual: res.qual || {},
    player: publicPlayer(pid, p),
    league: { tierIndex: p.tier || 0, rank, standings, weekEnds: weekEndsMs(now), lastResult: p.resultWeek === week ? p.lastResult || "" : "", up: zones.up, down: zones.down, dq },
    prize: prize.on ? { on: true, since: prize.since, dayCap: prize.dayCap } : null,
    boards: {
      top: mark(((top.exists && top.data().list) || []).map((r) => ({ p: r.p, name: r.n, avatar: r.a, club: !!r.c, level: r.l, xp: r.x, pub: r.u || null }))),
      micdrop: { day: today, n: micdropNum(now), list: mark(((md.exists && md.data().list) || []).map((r) => ({ p: r.p, name: r.n, avatar: r.a, club: !!r.c, score: r.s, grid: r.g, pub: r.u || null }))) },
    },
  };
});

/* ───────────────────────── feedback from players ───────────────────────── */
const fbCalls = new Map();
exports.arenaFeedback = onCall({ cors: true, timeoutSeconds: 20 }, async (req) => {
  const d = req.data || {};
  const text = String(d.text || "").replace(/\s+/g, " ").trim().slice(0, 2000);
  const rating = clampInt(d.rating, 0, 5);
  if (!text && !rating) throw new HttpsError("invalid-argument", "Write a few words first.");
  let pid = null;
  if (typeof d.token === "string" && d.token.length >= 20) pid = await sessionPid(d.token).catch(() => null);
  const who = pid || clientIp(req.rawRequest) || "anon";
  const now = Date.now();
  const c = fbCalls.get(who);
  if (c && now - c[1] < 3600e3 && c[0] >= 10) throw new HttpsError("resource-exhausted", "Thanks! That's a lot of feedback for one hour.");
  fbCalls.set(who, c && now - c[1] < 3600e3 ? [c[0] + 1, c[1]] : [1, now]);
  let name = "";
  if (pid) { const ps = await db().doc(`arenaPlayers/${pid}`).get(); name = ps.exists ? String(ps.data().name || "") : ""; }
  await db().collection("arenaFeedback").add({ pid, name, text, rating, ctx: String(d.ctx || "").slice(0, 40), ver: String(d.ver || "").slice(0, 20), at: now });
  return { ok: true };
});

/* ───────────────────────── admin: contest settings and every player's details ───────────────────────── */
function trustLabel(p, pinned) {
  const ks = Object.values(p.dk || {}).sort((a, b) => (b.at || 0) - (a.at || 0)).map((k) => keyStatus(k, pinned));
  if (!ks.length) return "none";
  if (ks.some((k) => k.ok && k.trusted)) return "trusted";
  const k = ks[0];
  return k.why === "unlocked" ? "unlocked" : k.why === "signature" ? "modified" : k.why === "software" ? "nohw" : "bad";
}
const SERIOUS = ["badsig", "key-signature", "rooted", "debugger", "emulator", "clock", "replay", "overlap", "rate"];
const cleanPid = (v) => (typeof v === "string" && /^[A-Za-z0-9_-]{6,100}$/.test(v) ? v : "");

exports.arenaAdmin = onCall({ cors: true, timeoutSeconds: 120, memory: "512MiB" }, async (req) => {
  const who = await requireAdmin(req);
  const d = req.data || {};
  const now = Date.now();
  const action = String(d.action || "");
  if (action === "overview") {
    const [cfg, qs, board, fb] = await Promise.all([
      contestSettings(true), db().collection("arenaPlayers").get(), contestStandings(false),
      db().collection("arenaFeedback").orderBy("at", "desc").limit(80).get(),
    ]);
    const players = [];
    qs.forEach((doc) => players.push({ id: doc.id, ...doc.data() }));
    const byDev = {};
    for (const p of players) for (const dv of p.devs || []) (byDev[dv] = byDev[dv] || []).push(p);
    const sigSeen = {};
    for (const p of players) {
      const mine = new Set();
      for (const k of Object.values(p.dk || {})) for (const x of k.sigs || []) mine.add(x);
      for (const x of mine) sigSeen[x] = (sigSeen[x] || 0) + 1;
    }
    const today = dayKey(now), weekAgo = dayKey(now - 6 * DAY_MS);
    const rows = players.map((p) => {
      const shared = [...new Set((p.devs || []).flatMap((dv) => (byDev[dv] || []).filter((o) => o.id !== p.id).map((o) => o.name || "Speaker")))];
      const similar = players.filter((o) => o.id !== p.id && CONTEST.similarNames(o.name, p.name)).map((o) => o.name || "Speaker").slice(0, 5);
      const dv = Object.entries(p.days || {});
      const rank = board && board.ranks ? board.ranks[p.id] : null;
      const serious = SERIOUS.reduce((a, k) => a + ((p.nq || {})[k] || 0), 0);
      const nqTop = Object.entries(p.nq || {}).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, n]) => [k, n]);
      return {
        pid: p.id, name: p.name || "Speaker", email: p.email || "", avatar: p.avatar || "🙂", club: !!p.club,
        level: levelFromXp(p.xp || 0), xp: p.xp || 0, rounds: p.rounds || 0, q: p.cq || 0,
        secs: dv.reduce((a, [, v]) => a + (v[1] || 0), 0), appSecs: Object.values(p.use || {}).reduce((a, v) => a + (v[0] || 0), 0),
        daysActive: dv.length, today: p.days && p.days[today] ? p.days[today][0] : 0, week: dv.filter(([k]) => k >= weekAgo).reduce((a, [, v]) => a + v[0], 0),
        last: p.lastSeen || 0, joined: p.createdAt || 0,
        pts: rank ? rank[1] : 0, rank: rank ? rank[0] : 0, games: rank ? rank[2] : 0,
        hide: !!p.hideBoard, dq: !!p.dq, vchk: p.vchk || null, trust: trustLabel(p, cfg.app.sigs), ver: p.ver || "",
        shared, similar, serious, nqTop, ai: p.aiN || 0,
      };
    });
    const stats = {
      players: rows.length, activeToday: rows.filter((r) => r.today > 0).length, activeWeek: rows.filter((r) => r.week > 0).length,
      roundsToday: rows.reduce((a, r) => a + r.today, 0), qualifying: rows.reduce((a, r) => a + r.q, 0), ranked: board ? board.total || 0 : 0,
      trusted: rows.filter((r) => r.trust === "trusted").length,
    };
    const feedback = [];
    fb.forEach((doc) => { const f = doc.data(); feedback.push({ id: doc.id, pid: f.pid || null, name: f.name || "", text: f.text || "", rating: f.rating || 0, ctx: f.ctx || "", at: f.at || 0 }); });
    return { cfg: cfg.contest, sigs: cfg.app.sigs, sigSeen, rows, stats, feedback, reasons: CONTEST.REASONS };
  }
  if (action === "player") {
    const pid = cleanPid(d.pid);
    if (!pid) throw new HttpsError("invalid-argument", "Unknown player.");
    const [ps, rs, fb, all, cfg, board] = await Promise.all([
      db().doc(`arenaPlayers/${pid}`).get(),
      db().collection(`arenaLog/${pid}/r`).orderBy("at", "desc").limit(1500).get(),
      db().collection("arenaFeedback").where("pid", "==", pid).limit(100).get(),
      db().collection("arenaPlayers").get(), contestSettings(), contestStandings(false),
    ]);
    if (!ps.exists) throw new HttpsError("not-found", "That player isn't here any more.");
    const p = ps.data();
    const rounds = [];
    rs.forEach((doc) => rounds.push({ rid: doc.id, ...doc.data() }));
    rounds.sort((a, b) => (a.at || 0) - (b.at || 0));
    const sharedDevice = [], similar = [];
    all.forEach((doc) => {
      if (doc.id === pid) return;
      const o = doc.data();
      if ((o.devs || []).some((x) => (p.devs || []).includes(x))) sharedDevice.push(o.name || "Speaker");
      if (CONTEST.similarNames(o.name, p.name)) similar.push(o.name || "Speaker");
    });
    const feedback = [];
    fb.forEach((doc) => { const f = doc.data(); feedback.push({ text: f.text || "", rating: f.rating || 0, ctx: f.ctx || "", at: f.at || 0 }); });
    feedback.sort((a, b) => b.at - a.at);
    const rank = board && board.ranks ? board.ranks[pid] : null;
    return {
      player: {
        pid, name: p.name || "Speaker", email: p.email || "", avatar: p.avatar || "🙂", club: !!p.club, xp: p.xp || 0, level: levelFromXp(p.xp || 0),
        tier: p.tier || 0, streak: p.streak || 0, rounds: p.rounds || 0, q: p.cq || 0, joined: p.createdAt || 0, last: p.lastSeen || 0, ver: p.ver || "",
        days: p.days || {}, hours: p.hours || [], wdays: p.wdays || [], gmix: p.gmix || {}, use: p.use || {}, nq: p.nq || {}, cb: p.cb || {},
        hide: !!p.hideBoard, dq: !!p.dq, vchk: p.vchk || null, card: p.card || null, devs: p.devs || [], pub: p.pub || "",
        pts: rank ? rank[1] : 0, rank: rank ? rank[0] : 0, games: rank ? rank[2] : 0, trust: trustLabel(p, cfg.app.sigs),
      },
      keys: Object.entries(p.dk || {}).map(([kid, k]) => ({ kid, lvl: k.lvl, locked: k.lk, boot: k.bt, sigs: k.sigs || [], patch: k.patch || 0, os: k.os || 0, model: k.model || "", sdk: k.sdk || 0, at: k.at || 0, dev: k.dev || "", status: keyStatus(k, cfg.app.sigs) })),
      rounds: rounds.slice().reverse(),
      flags: CONTEST.flagsFor(rounds, { sharedDevice, similar }),
      feedback, reasons: CONTEST.REASONS, notes: CONTEST.NOTES, official: cfg.app.sigs,
    };
  }
  if (action === "saveContest") {
    const title = String(d.title || "").trim().slice(0, 80);
    const body = String(d.body || "").trim().slice(0, 800);
    await db().doc("arenaConfig/contest").set({ title, body, on: d.on !== false, by: who.name, at: now });
    cfgMem.at = 0;
    return { ok: true, cfg: { title, body, on: d.on !== false } };
  }
  if (action === "pinSig" || action === "unpinSig") {
    const list = (Array.isArray(d.sigs) ? d.sigs : [d.sig]).map((x) => String(x || "").toLowerCase()).filter((x) => /^[0-9a-f]{64}$/.test(x));
    if (!list.length) throw new HttpsError("invalid-argument", "That isn't an app signature.");
    const ref = db().doc("arenaConfig/app");
    const cur = await ref.get();
    const old = cur.exists && Array.isArray(cur.data().sigs) ? cur.data().sigs : [];
    const sigs = action === "pinSig" ? [...new Set([...old, ...list])] : old.filter((x) => !list.includes(x));
    await ref.set({ sigs, by: who.name, at: now });
    cfgMem.at = 0;
    await contestStandings(true);
    return { ok: true, sigs };
  }
  if (action === "hide" || action === "dq") {
    const pid = cleanPid(d.pid);
    if (!pid) throw new HttpsError("invalid-argument", "Unknown player.");
    const on = !!d.on;
    await db().doc(`arenaPlayers/${pid}`).update(action === "hide" ? { hideBoard: on } : { dq: on });
    if (on) {
      const tref = db().doc(TOP_BOARD);
      await db().runTransaction(async (tx) => {
        const t = await tx.get(tref);
        if (t.exists) tx.set(tref, { list: (t.data().list || []).filter((r) => r.p !== pid) }, { merge: true });
      });
    }
    await contestStandings(true);
    return { ok: true };
  }
  if (action === "verify") {
    const pid = cleanPid(d.pid);
    if (!pid) throw new HttpsError("invalid-argument", "Unknown player.");
    const vchk = { done: !!d.done, note: String(d.note || "").slice(0, 300), at: now, by: who.name };
    await db().doc(`arenaPlayers/${pid}`).update({ vchk });
    return { ok: true, vchk };
  }
  throw new HttpsError("invalid-argument", "Unknown action.");
});

/* ───────────────────────── member search (signed-in players) ───────────────────────── */

const peopleCalls = new Map(); // pid -> [count, windowStart], best effort per server instance
function peopleLimit(pid) {
  const now = Date.now(), w = peopleCalls.get(pid);
  if (!w || now - w[1] > 60000) { peopleCalls.set(pid, [1, now]); return; }
  if (++w[0] > 60) throw new HttpsError("resource-exhausted", "Slow down a little and try again in a minute.");
}
async function sessionPid(token) {
  if (typeof token !== "string" || token.length < 20 || token.length > 100) throw new HttpsError("unauthenticated", "Please sign in again.");
  const ss = await db().doc(`arenaSessions/${sha(token)}`).get();
  if (!ss.exists) throw new HttpsError("unauthenticated", "Please sign in again.");
  return ss.data().pid;
}
const searchRow = (p) => ({ pub: p.pub, name: p.name || "Speaker", avatar: p.avatar || "🙂", club: !!p.club, level: levelFromXp(p.xp || 0), tier: p.tier || 0 });
/** What anyone signed in may see about a player: no email, no rounds, no exact times. */
function safeProfile(p, me, rank) {
  const c = p.card || {};
  const joined = p.createdAt ? new Date(p.createdAt + IST_MS).toISOString().slice(0, 7) : "";
  return {
    pub: p.pub, name: p.name || "Speaker", avatar: p.avatar || "🙂", club: !!p.club,
    level: levelFromXp(p.xp || 0), xp: p.xp || 0, tier: p.tier || 0, tierName: TIER_NAMES[p.tier || 0], rank: rank || 0,
    streak: c.streak != null ? c.streak : (p.streak || 0), bestStreak: c.bestStreak || 0,
    rounds: Math.max(p.rounds || 0, c.rounds || 0), mins: c.mins || 0, words: c.words || 0,
    badges: c.badges || [], rare: c.rare || [], skills: c.skills || {}, best: c.best || {}, fav: c.fav || "",
    joined, active: !!p.lastSeen && Date.now() - p.lastSeen < 7 * DAY_MS, me: !!me, hidden: me ? !!p.hidden : undefined,
  };
}

exports.arenaPeople = onCall({ cors: true, timeoutSeconds: 20 }, async (req) => {
  const d = req.data || {};
  const pid = await sessionPid(d.token);
  peopleLimit(pid);
  if (d.action === "search") {
    const q = String(d.q || "").toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^\p{L}\p{N} ]+/gu, " ").trim();
    const first = q.split(" ").filter((w) => w.length >= 2)[0];
    if (!first) return { results: [] };
    const snap = await db().collection("arenaPlayers").where("keys", "array-contains", first.slice(0, 12)).limit(60).get();
    const rest = q.split(" ").filter((w) => w.length >= 1).slice(1);
    const rows = snap.docs.map((s) => ({ id: s.id, p: s.data() }))
      .filter(({ id, p }) => p.pub && (!p.hidden || id === pid) && rest.every((w) => (p.keys || []).some((k) => k.startsWith(w.slice(0, 12))) || String(p.name || "").toLowerCase().includes(w)))
      .sort((a, b) => (String(b.p.name || "").toLowerCase().startsWith(q) - String(a.p.name || "").toLowerCase().startsWith(q)) || (b.p.xp || 0) - (a.p.xp || 0))
      .slice(0, 20)
      .map(({ id, p }) => ({ ...searchRow(p), me: id === pid }));
    return { results: rows };
  }
  if (d.action === "profile") {
    const pub = String(d.pub || "");
    if (!/^[A-Za-z0-9_-]{8,20}$/.test(pub)) throw new HttpsError("not-found", "That speaker isn't here.");
    const m = await db().doc(`arenaPub/${pub}`).get();
    if (!m.exists) throw new HttpsError("not-found", "That speaker isn't here.");
    const tid = m.data().pid;
    const ps = await db().doc(`arenaPlayers/${tid}`).get();
    if (!ps.exists) throw new HttpsError("not-found", "That speaker isn't here.");
    const p = ps.data();
    const me = tid === pid;
    if (p.hidden && !me) throw new HttpsError("not-found", "This speaker keeps their profile private.");
    let rank = 0;
    if (p.group && p.week === weekKey(Date.now())) {
      const gs = await db().doc(`arenaGroups/${p.group}`).get();
      if (gs.exists) {
        const rows = Object.entries(gs.data().m || {}).filter(([, v]) => !v.dq).sort((a, b) => (b[1].x || 0) - (a[1].x || 0) || String(a[1].n || "").localeCompare(String(b[1].n || "")));
        rank = rows.findIndex(([k]) => k === tid) + 1;
      }
    }
    return { profile: safeProfile(p, me, rank) };
  }
  if (d.action === "privacy") {
    const hidden = !!d.hidden;
    await db().doc(`arenaPlayers/${pid}`).update({ hidden });
    return { ok: true, hidden };
  }
  throw new HttpsError("invalid-argument", "Unknown action.");
});

/* ───────────────────────── Prize check (club admins) ───────────────────────── */

/** Only club admins (role admin or core in users/{uid}, like the website's rules). */
async function requireAdmin(req) {
  const a = req.auth;
  if (!a || !a.uid) throw new HttpsError("unauthenticated", "Sign in to the dashboard first.");
  const provider = a.token && a.token.firebase && a.token.firebase.sign_in_provider;
  if (provider === "anonymous") throw new HttpsError("permission-denied", "Only club admins can do this.");
  const u = await db().doc(`users/${a.uid}`).get();
  const role = u.exists ? String(u.data().role || "") : "";
  if (!["admin", "core"].includes(role)) throw new HttpsError("permission-denied", "Only club admins can do this.");
  return { uid: a.uid, name: (u.data().name || u.data().displayName || "").toString().slice(0, 60) };
}

const weekFor = (which, now) => weekKey(which === "last" ? now - 7 * DAY_MS : now);

/** Every league group of a week (all tiers). */
async function weekGroups(week) {
  const ptrs = await Promise.all(TIER_NAMES.map((_, t) => db().doc(`arenaWeeks/${week}_${t}`).get()));
  const ids = [];
  ptrs.forEach((s, t) => { if (s.exists) for (let i = 0; i <= (s.data().n || 0); i++) ids.push(`${week}_${t}_${i}`); });
  const snaps = await Promise.all(ids.map((id) => db().doc(`arenaGroups/${id}`).get()));
  return snaps.map((s, i) => ({ id: ids[i], tier: Number(ids[i].split("_")[1]) || 0, m: s.exists ? s.data().m || {} : {} }));
}

/** One player's week, summed up for the admins. */
function summarise(list) {
  const out = { rounds: list.length, counted: 0, notCounted: {}, notes: {}, flags: {}, cam: 0, fc: 0, ls: 0, lsN: 0, speakMin: 0, days: 0, content: {} };
  const days = new Set();
  let fcN = 0;
  for (const r of list) {
    days.add(dayKey(r.at || 0));
    out.speakMin += (r.sp || 0) / 60;
    if (r.ok === "no") out.notCounted[r.why || "?"] = (out.notCounted[r.why || "?"] || 0) + 1; else out.counted++;
    if (r.ok === "rv") String(r.why || "").split(",").filter(Boolean).forEach((k) => { out.notes[k] = (out.notes[k] || 0) + 1; });
    if (r.f) out.flags[r.f] = (out.flags[r.f] || 0) + 1;
    if (r.cam === 1) out.cam++;
    if (r.fc >= 0) { out.fc += r.fc; fcN++; }
    if (r.ls >= 0) { out.ls += r.ls; out.lsN++; }
    if (r.cv) out.content[r.cv] = (out.content[r.cv] || 0) + 1;
  }
  out.fc = fcN ? Math.round(out.fc / fcN * 100) / 100 : -1;
  out.ls = out.lsN ? Math.round(out.ls / out.lsN * 100) / 100 : -1;
  out.speakMin = Math.round(out.speakMin);
  out.days = days.size;
  const no = Object.values(out.notCounted).reduce((a, b) => a + b, 0);
  const bad = (out.notCounted.lips || 0) + (out.notCounted.content || 0);
  const timing = (out.flags.overlap || 0) + (out.flags.rate || 0);
  const noteN = Object.values(out.notes).reduce((a, b) => a + b, 0);
  out.risk = !list.length ? "none"
    : bad >= 3 || timing >= 2 || (out.notes.ai || 0) >= 3 || (list.length >= 5 && bad / list.length > 0.25) ? "suspicious"
      : no / list.length > 0.3 || noteN / list.length > 0.3 || timing ? "check" : "clean";
  return out;
}

exports.arenaPrizeReport = onCall({ cors: true, timeoutSeconds: 60 }, async (req) => {
  await requireAdmin(req);
  const now = Date.now();
  const which = req.data && req.data.week === "last" ? "last" : "this";
  const week = weekFor(which, now);
  const [groups, marksSnap, prize] = await Promise.all([weekGroups(week), db().doc(`arenaPrize/${week}`).get(), prizeConfig()]);
  const marks = (marksSnap.exists && marksSnap.data().marks) || {};
  const all = [];
  groups.forEach((g) => Object.entries(g.m).forEach(([pid, v]) => all.push({ pid, group: g.id, tier: g.tier, name: v.n || "Speaker", avatar: v.a || "🙂", club: !!v.c, xp: v.x || 0, dq: !!v.dq })));
  all.sort((a, b) => b.xp - a.xp || a.name.localeCompare(b.name));
  const top = all.slice(0, 25);
  const [logs, players] = await Promise.all([
    Promise.all(top.map((r) => db().doc(`arenaRounds/${week}_${r.pid}`).get())),
    Promise.all(top.map((r) => db().doc(`arenaPlayers/${r.pid}`).get())),
  ]);
  const rows = top.map((r, i) => {
    const list = logs[i].exists && Array.isArray(logs[i].data().list) ? logs[i].data().list : [];
    const p = players[i].exists ? players[i].data() : {};
    return { ...r, email: p.email || "", level: levelFromXp(p.xp || 0), mark: marks[r.pid] || null, sum: summarise(list), recent: list.slice(-40).reverse() };
  });
  return {
    week, which, weekEnds: weekEndsMs(which === "last" ? now - 7 * DAY_MS : now), players: all.length,
    prize: { on: prize.on, since: prize.since, dayCap: prize.dayCap }, rows,
    tiers: TIER_NAMES,
  };
});

exports.arenaPrizeMark = onCall({ cors: true, timeoutSeconds: 30 }, async (req) => {
  const admin_ = await requireAdmin(req);
  const d = req.data || {};
  const now = Date.now();
  if (d.action === "mode") {
    const ref = db().doc("arenaConfig/prize");
    const cur = await ref.get();
    const was = cur.exists ? cur.data() : {};
    const on = !!d.on;
    const dayCap = d.dayCap != null ? clampInt(d.dayCap, 100, MAX_DAY_XP) : (was.dayCap || PRIZE_DAY_CAP);
    const next = { on, dayCap, since: on ? (was.on ? was.since || now : now) : 0, by: admin_.uid, byName: admin_.name, at: now };
    await ref.set(next);
    prizeCache = { on, since: next.since, dayCap };
    prizeCacheAt = now;
    return { ok: true, prize: { on, since: next.since, dayCap } };
  }
  if (d.action === "mark") {
    const week = weekFor(d.week === "last" ? "last" : "this", now);
    const pid = String(d.pid || "");
    const group = String(d.group || "");
    const status = ["ok", "dq", ""].includes(d.status) ? d.status : null;
    if (!/^[a-f0-9]{32}$/.test(pid) || status == null || !group.startsWith(week + "_")) throw new HttpsError("invalid-argument", "Something's missing. Refresh and try again.");
    const gref = db().doc(`arenaGroups/${group}`);
    const mref = db().doc(`arenaPrize/${week}`);
    await db().runTransaction(async (tx) => {
      const [gs, ms] = await Promise.all([tx.get(gref), tx.get(mref)]);
      const m = gs.exists ? gs.data().m || {} : {};
      if (!m[pid]) throw new HttpsError("not-found", "That player isn't in this league group.");
      const marks = (ms.exists && ms.data().marks) || {};
      if (status) marks[pid] = { s: status, note: String(d.note || "").replace(/[<>]/g, "").slice(0, 200), by: admin_.uid, byName: admin_.name, at: now };
      else delete marks[pid];
      tx.set(mref, { week, marks, updatedAt: now });
      tx.set(gref, { m: { [pid]: { ...m[pid], dq: status === "dq" } } }, { merge: true });
    });
    return { ok: true };
  }
  throw new HttpsError("invalid-argument", "Unknown action.");
});

/** Keeps a document's `list` as the top 20 by score(r); one row per player. */
function upsertTop(ref, row, score, keepBest = false) {
  return db().runTransaction(async (tx) => {
    const s = await tx.get(ref);
    let list = (s.exists && s.data().list) || [];
    const old = list.find((r) => r.p === row.p);
    if (old && keepBest && score(old) >= score(row)) {
      if (old.n === row.n && old.a === row.a) return;
      row = { ...row, s: old.s, g: old.g };
    }
    list = list.filter((r) => r.p !== row.p);
    list.push(row);
    list.sort((a, b) => score(b) - score(a));
    list = list.slice(0, 20);
    if (!list.some((r) => r.p === row.p) && !old) return; // didn't make the list
    tx.set(ref, { list, updatedAt: Date.now() });
  });
}

// For tests (not enumerable, so index.js doesn't export it as a function).
Object.defineProperty(exports, "_arena", { enumerable: false, value: { settle, zonesFor, levelFromXp, cleanName, cleanGrid, weekKey, weekEndsMs, dayKey, emailId, codeHash, normEmail, fairness, summarise, nameKeys, cleanCard, resetPrizeCache: () => { prizeCache = null; } } });
