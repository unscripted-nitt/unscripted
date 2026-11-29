/**
 * functions/arena.js — Unscripted Arena (speaking games in the Android app)
 * ============================================================
 * The games run entirely on the phone. These functions only handle the
 * optional account (email + 6-digit code), saving XP, weekly leagues and the
 * daily Mic Drop board. Nothing here is used by the website.
 *
 *   arenaStart  — emails a 6-digit sign-in code (rate limited)
 *   arenaVerify — checks the code, creates/loads the player, returns a token
 *   arenaSync   — adds new rounds (deduplicated, XP capped), settles last
 *                 week's league, and returns the league + boards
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

/* ───────────────────────── arenaSync ───────────────────────── */

/** League result for one player from a finished (frozen) week's group. */
function settle(groupData, pid, tier) {
  const m = (groupData && groupData.m) || {};
  const rows = Object.entries(m).map(([k, v]) => ({ k, x: v.x || 0, n: v.n || "" }))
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
  const prof = d.profile || {};

  const res = await db().runTransaction(async (tx) => {
    const ps = await tx.get(pref);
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

    // 2. New rounds: each counted once, XP capped per round and per day.
    const seen = new Set(p.rids || []);
    const fresh = [];
    let dayXp = p.day === today ? (p.dayXp || 0) : 0;
    let gained = 0;
    let rounds = 0;
    let micdrop = null;
    const list = (Array.isArray(d.rounds) ? d.rounds : []).slice(0, 50);
    for (const r of list) {
      if (!r || typeof r.rid !== "string" || !/^[a-z0-9]{8,40}$/.test(r.rid) || seen.has(r.rid)) continue;
      seen.add(r.rid);
      fresh.push(r.rid);
      const at = Number(r.at);
      if (!GAMES.includes(r.game) || !(at > now - 14 * DAY_MS && at < now + 10 * 60e3)) continue;
      const add = Math.min(clampInt(r.xp, 0, MAX_ROUND_XP), Math.max(0, MAX_DAY_XP - dayXp));
      dayXp += add;
      gained += add;
      rounds++;
      if (r.mode === "micdrop" && (r.micdrop === today || r.micdrop === yesterday)) {
        const score = clampInt(r.score, 0, 1000);
        if (!micdrop || score > micdrop.s) micdrop = { day: r.micdrop, s: score, g: cleanGrid(r.grid) };
      }
    }

    const name = cleanName(prof.name) || p.name || "Speaker";
    const avatar = prof.avatar && AVATARS.includes(prof.avatar) ? prof.avatar : (p.avatar || "🙂");
    const xp = (p.xp || 0) + gained;
    const level = levelFromXp(xp);

    // 3. Join this week's league with the first XP of the week.
    let ptr = null;
    if (!group && gained > 0) {
      const ptrRef = db().doc(`arenaWeeks/${week}_${tier}`);
      const ps2 = await tx.get(ptrRef);
      let n = ps2.exists ? ps2.data().n || 0 : 0;
      let count = ps2.exists ? ps2.data().count || 0 : 0;
      if (count >= GROUP_SIZE) { n += 1; count = 0; }
      group = `${week}_${tier}_${n}`;
      ptr = { ref: ptrRef, data: { week, tier, n, count: count + 1 } };
    }
    if (group) weekXp += gained;

    // ---- writes (all reads are done) ----
    if (ptr) tx.set(ptr.ref, ptr.data);
    if (group && (gained > 0 || name !== p.name || avatar !== p.avatar || ptr)) {
      tx.set(db().doc(`arenaGroups/${group}`), { week, tier, m: { [pid]: { n: name, a: avatar, x: weekXp, l: level, c: !!p.club } } }, { merge: true });
    }
    const upd = {
      name, avatar, xp, tier, group, weekXp, lastResult, resultWeek,
      week: group ? week : "",
      day: today, dayXp, rounds: (p.rounds || 0) + rounds,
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
  if (gs && gs.exists) {
    standings = Object.entries(gs.data().m || {})
      .map(([k, v]) => ({ name: v.n || "Speaker", avatar: v.a || "🙂", xp: v.x || 0, level: v.l || 1, club: !!v.c, me: k === pid }))
      .sort((a, b) => b.xp - a.xp || a.name.localeCompare(b.name));
    rank = standings.findIndex((r) => r.me) + 1;
  }
  const zones = zonesFor(standings.length);
  const mark = (rows) => rows.map(({ p: id, ...r }) => ({ ...r, me: id === pid }));
  return {
    player: publicPlayer(pid, p),
    league: { tierIndex: p.tier || 0, rank, standings, weekEnds: weekEndsMs(now), lastResult: p.resultWeek === week ? p.lastResult || "" : "", up: zones.up, down: zones.down },
    boards: {
      top: mark(((top.exists && top.data().list) || []).map((r) => ({ p: r.p, name: r.n, avatar: r.a, club: !!r.c, level: r.l, xp: r.x }))),
      micdrop: { day: today, n: micdropNum(now), list: mark(((md.exists && md.data().list) || []).map((r) => ({ p: r.p, name: r.n, avatar: r.a, club: !!r.c, score: r.s, grid: r.g }))) },
    },
  };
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
Object.defineProperty(exports, "_arena", { enumerable: false, value: { settle, zonesFor, levelFromXp, cleanName, cleanGrid, weekKey, weekEndsMs, dayKey, emailId, codeHash, normEmail } });
