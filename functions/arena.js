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
 *   arenaBoards/top          all-time top 20
 *   arenaMicdrop/{day}       that day's Mic Drop top 20
 *   arenaRounds/{week_pid}   a player's rounds that week, with fair-play numbers
 *   arenaConfig/prize        prize week on/off (set by admins)
 *   arenaPrize/{week}        admins' verify / disqualify marks for that week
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
const IST_MS = 5.5 * 3600e3;

/* ───────────────────────── small helpers ───────────────────────── */

const sha = (s) => crypto.createHash("sha256").update(String(s)).digest("hex");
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
  return { id, name: p.name || "", avatar: p.avatar || "🙂", club: !!p.club, xp: p.xp || 0, level: levelFromXp(p.xp || 0), tier: p.tier || 0, streak: p.streak || 0 };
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
      if (name) upd.name = name;
      if (d.avatar && AVATARS.includes(d.avatar)) upd.avatar = avatar;
      tx.update(pref, upd);
      return { ...p, ...upd };
    }
    const p = {
      email, name: name || "Speaker", avatar, club,
      xp: clampInt(guest.xp, 0, MAX_GUEST_XP), streak: clampInt(guest.streak, 0, 3650), rounds: 0,
      tier: 0, week: "", group: "", weekXp: 0, day: "", dayXp: 0, rids: [], lastResult: "",
      createdAt: now, lastSeen: now,
    };
    tx.set(pref, p);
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
    let dayXp = p.day === today ? (p.dayXp || 0) : 0;
    let lday = p.lday === today ? (p.ldayXp || 0) : 0;
    let gained = 0;
    let leagueGain = 0;
    let rounds = 0;
    let micdrop = null;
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
      if (r.mode === "micdrop" && (r.micdrop === today || r.micdrop === yesterday) && flag !== "overlap" && flag !== "rate") {
        const score = clampInt(r.score, 0, 1000);
        if (!micdrop || score > micdrop.s) micdrop = { day: r.micdrop, s: score, g: cleanGrid(r.grid) };
      }
    }
    spans.sort((a, b) => a[1] - b[1]);

    const name = cleanName(prof.name) || p.name || "Speaker";
    const avatar = prof.avatar && AVATARS.includes(prof.avatar) ? prof.avatar : (p.avatar || "🙂");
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
    if (group && (leagueGain > 0 || name !== p.name || avatar !== p.avatar || ptr)) {
      tx.set(db().doc(`arenaGroups/${group}`), { week, tier, m: { [pid]: { n: name, a: avatar, x: weekXp, l: level, c: !!p.club } } }, { merge: true });
    }
    if (logs.length) {
      const old = ls.exists && Array.isArray(ls.data().list) ? ls.data().list : [];
      tx.set(logRef, { pid, week, list: [...old, ...logs].slice(-LOG_MAX), updatedAt: now });
    }
    const upd = {
      name, avatar, xp, tier, group, weekXp, lastResult, resultWeek,
      week: group ? week : "",
      day: today, dayXp, lday: today, ldayXp: lday, spans: spans.slice(-80), rounds: (p.rounds || 0) + rounds,
      streak: d.state && d.state.streak != null ? clampInt(d.state.streak, 0, 3650) : (p.streak || 0),
      rids: [...(p.rids || []), ...fresh].slice(-300),
      lastSeen: now,
    };
    tx.update(pref, upd);
    return { p: { ...p, ...upd }, gained, micdrop, renamed: name !== p.name || avatar !== p.avatar };
  });
  if (res.gone) throw new HttpsError("unauthenticated", "Please sign in again.");
  const p = res.p;
  const level = levelFromXp(p.xp);

  // 4. Boards (small top-20 lists in one document each).
  const entry = { p: pid, n: p.name, a: p.avatar, c: !!p.club, l: level };
  const boardUpdates = [];
  if (res.gained > 0 || res.renamed) {
    boardUpdates.push(upsertTop(db().doc("arenaBoards/top"), { ...entry, x: p.xp }, (r) => r.x));
  }
  if (res.micdrop) {
    boardUpdates.push(upsertTop(db().doc(`arenaMicdrop/${res.micdrop.day}`), { ...entry, s: res.micdrop.s, g: res.micdrop.g }, (r) => r.s, true));
  }
  await Promise.all(boardUpdates).catch((e) => console.error("arenaSync: boards", e && e.message));

  const [gs, top, md] = await Promise.all([
    p.group ? db().doc(`arenaGroups/${p.group}`).get() : null,
    db().doc("arenaBoards/top").get(),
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
      .map(([k, v]) => ({ name: v.n || "Speaker", avatar: v.a || "🙂", xp: v.x || 0, level: v.l || 1, club: !!v.c, me: k === pid }))
      .sort((a, b) => b.xp - a.xp || a.name.localeCompare(b.name));
    rank = standings.findIndex((r) => r.me) + 1;
  }
  const zones = zonesFor(standings.length);
  const mark = (rows) => rows.map(({ p: id, ...r }) => ({ ...r, me: id === pid }));
  return {
    player: publicPlayer(pid, p),
    league: { tierIndex: p.tier || 0, rank, standings, weekEnds: weekEndsMs(now), lastResult: p.resultWeek === week ? p.lastResult || "" : "", up: zones.up, down: zones.down, dq },
    prize: prize.on ? { on: true, since: prize.since, dayCap: prize.dayCap } : null,
    boards: {
      top: mark(((top.exists && top.data().list) || []).map((r) => ({ p: r.p, name: r.n, avatar: r.a, club: !!r.c, level: r.l, xp: r.x }))),
      micdrop: { day: today, n: micdropNum(now), list: mark(((md.exists && md.data().list) || []).map((r) => ({ p: r.p, name: r.n, avatar: r.a, club: !!r.c, score: r.s, grid: r.g }))) },
    },
  };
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
Object.defineProperty(exports, "_arena", { enumerable: false, value: { settle, zonesFor, levelFromXp, cleanName, cleanGrid, weekKey, weekEndsMs, dayKey, emailId, codeHash, normEmail, fairness, summarise, resetPrizeCache: () => { prizeCache = null; } } });
