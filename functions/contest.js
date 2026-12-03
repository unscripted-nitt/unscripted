"use strict";
/*
 * The Arena contest: which rounds count, contest points, and red flags for admins.
 *
 * A round counts for the contest ("qualifies") only when the phone's secure key signed it and
 * everything the phone measured agrees: real voice and words through the speech checker, the
 * camera seeing a face whose lips move, a round length that matches the phone's own clocks, and
 * no debugger, root or emulator. Every round still earns XP and levels; this only decides the
 * contest.
 *
 * Contest points reward skill, not hours: for each of the 7 games, your best qualifying score
 * compared with everyone's best (so games with different scales are fair), plus your form (the
 * average of your last 20 qualifying rounds). Playing more doesn't add points; playing better does.
 */

const GAMES = ["audience", "flight", "pause", "mines", "racer", "hotseat", "forge"];
// Rough "very good round" scores, used only until a game has enough players to compare with.
const REF = { audience: 950, flight: 1500, pause: 900, mines: 900, racer: 900, hotseat: 850, forge: 600 };
const NORM_CAP = 1.3;
const FORM_N = 20;

const REASONS = {
  unsigned: "Played on an app version that can't sign rounds (update the app)",
  badsig: "The round's signature didn't match (edited after it was played)",
  "key-software": "This phone has no secure hardware for the contest key",
  "key-signature": "Played on a changed copy of the app (not the official one)",
  "key-package": "The key belongs to another app",
  "key-root": "The phone's key isn't certified by Google",
  "key-chain": "The phone's key certificates don't fit together",
  "key-revoked": "Google has revoked this phone's key",
  "key-parse": "The phone's key certificate couldn't be read",
  "key-noattest": "The phone's key has no hardware certificate",
  "key-algorithm": "The phone's key is of the wrong kind",
  unlocked: "The phone's bootloader is unlocked or its software isn't verified",
  replay: "A round was sent twice",
  acct: "Played while signed in to a different account",
  notimed: "The phone didn't time this round",
  clock: "The phone's clock was changed",
  length: "The round's length doesn't match the phone's timer",
  short: "The round was too short",
  future: "The round is dated in the future",
  old: "The round is more than 3 weeks old",
  debugger: "A debugger was attached to the app",
  rooted: "The phone is rooted",
  emulator: "Played on an emulator",
  nopack: "The speech checker wasn't on",
  mic: "The speech checker didn't get the microphone's sound",
  voice: "Too little speaking",
  words: "The speech checker heard too few real words",
  content: "Random words or off-script reading",
  camera: "The camera wasn't on",
  face: "The face wasn't in view",
  lips: "The lips didn't move with the voice",
  forge: "Word Forge sentences weren't checked by the speech checker",
  overlap: "Overlapped another round",
  rate: "Too many rounds in an hour",
  "key-kid": "The phone's key didn't match its certificate",
  "key-challenge": "The phone's key certificate was for another key",
};
const NOTES = {
  ai: "Chatbot-style phrases", looking: "Looking away a lot while speaking", "lips-weak": "Lip check was unsure",
  "content-weak": "Off topic or unclear in places", adb: "USB debugging is on", devopt: "Developer options are on",
};

const n0 = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const bucket = (r) => (r.boss ? "b" : String(Math.min(3, Math.max(1, n0(r.diff) || 1))));

/**
 * Decides whether a round counts.
 *   rc   the round (from the signed payload when signed)
 *   pl   the signed payload ({ t0, t1, up0, up1, ctr, boot, ev, env }) or null
 *   key  the registered key ({ ok, trusted, why }) or null
 *   sig  "ok" | "bad" | "none"
 *   prev { ctr, clk: { boot, t1, up1 } } for this key
 * Returns { q, why: [reason codes], notes: [note codes], secs: phone-timed seconds }.
 */
function judgeRound(rc, pl, key, sig, prev = {}, now = Date.now()) {
  const why = [];
  const notes = [];
  if (sig === "bad") return { q: false, why: ["badsig"], notes, secs: 0 };
  if (sig !== "ok" || !pl) return { q: false, why: ["unsigned"], notes, secs: 0 };
  if (!key || !key.ok) why.push("key-" + ((key && key.why) || "parse"));
  else if (!key.trusted) why.push("unlocked");
  if (prev.ctr != null && n0(pl.ctr) <= n0(prev.ctr)) why.push("replay");
  const ev = pl.ev || {};
  const env = pl.env || {};
  const t0 = n0(pl.t0), t1 = n0(pl.t1), up0 = n0(pl.up0), up1 = n0(pl.up1);
  const secs = up1 > up0 ? (up1 - up0) / 1000 : 0;
  if (!t0 || n0(ev.rd) !== 1) why.push("notimed");
  else {
    if (Math.abs((t1 - t0) - (up1 - up0)) > 3000) why.push("clock");
    if (prev.clk && n0(prev.clk.boot) === n0(pl.boot) && n0(pl.boot) > 0 && up1 >= n0(prev.clk.up1)) {
      const drift = (t1 - n0(prev.clk.t1)) - (up1 - n0(prev.clk.up1));
      if (Math.abs(drift) > 120000 && !why.includes("clock")) why.push("clock");
    }
    if (Math.abs(n0(rc.secs) - secs) > 6 + 0.1 * secs) why.push("length");
    if (secs < 15) why.push("short");
  }
  if (t1 > now + 5 * 60e3) why.push("future");
  if (t1 && t1 < now - 21 * 864e5) why.push("old");
  if (n0(env.dbg)) why.push("debugger");
  if (n0(env.su) || n0(env.tk)) why.push("rooted");
  if (n0(env.emu)) why.push("emulator");
  if (n0(env.adb)) notes.push("adb");
  if (n0(env.devopt)) notes.push("devopt");

  const forge = rc.game === "forge";
  const S = Math.max(1, secs);
  if (n0(rc.asr) !== 1) why.push("nopack");
  else if (forge) {
    if (n0(rc.fv) < 1 || n0(ev.w) < 4) why.push("forge");
  } else {
    if (n0(ev.as) < 0.5 * S) why.push("mic");
    else if (n0(ev.vs) < Math.max(6, 0.2 * S)) why.push("voice");
    else if (n0(ev.w) < Math.max(8, 0.6 * n0(ev.vs))) why.push("words");
    if (rc.cv === "random" || rc.cv === "offscript") why.push("content");
    else if (rc.cv === "offtopic" || rc.cv === "unclear" || rc.cv === "thin" || rc.cv === "mixed") notes.push("content-weak");
  }
  const ff = n0(ev.ff), fs = n0(ev.fs);
  if (n0(rc.cam) !== 1 || ff < 0.5 * S) why.push("camera");
  else if (fs < 0.5 * ff) why.push("face");
  else if (rc.lv === "fail" || n0(ev.mm) < Math.max(3, 0.06 * fs)) why.push("lips");
  else if (rc.lv === "weak" || rc.lv === "none" || rc.lv === "short") notes.push("lips-weak");
  if (n0(rc.ai) >= 2) notes.push("ai");
  if (n0(rc.lk) > 0.5) notes.push("looking");
  return { q: why.length === 0, why: [...new Set(why)], notes, secs: Math.round(secs) };
}

const quantile = (arr, p) => {
  if (!arr.length) return 0;
  const a = [...arr].sort((x, y) => x - y);
  const i = (a.length - 1) * p, lo = Math.floor(i), hi = Math.ceil(i);
  return a[lo] + (a[hi] - a[lo]) * (i - lo);
};

/**
 * Contest standings from players' qualifying bests.
 *   players: [{ pid, name, avatar, club, pub, cb: { "game:bucket": score }, cr: [[game, bucket, score, at]], cq }]
 * Hidden or disqualified players are left out by the caller.
 */
function contestBoard(players) {
  const vals = {};
  for (const p of players) for (const [k, s] of Object.entries(p.cb || {})) (vals[k] = vals[k] || []).push(n0(s));
  const refs = {};
  for (const [k, list] of Object.entries(vals)) {
    const g = k.split(":")[0];
    // the 90th percentile of everyone's best; with few players, lean on the rough reference
    const q90 = quantile(list, 0.9);
    refs[k] = list.length >= 5 ? Math.max(q90, 1) : Math.max(1, (q90 + (REF[g] || 900)) / 2);
  }
  const norm = (k, s) => Math.min(NORM_CAP, n0(s) / (refs[k] || REF[k.split(":")[0]] || 900));
  const rows = players.map((p) => {
    const games = {};
    for (const [k, s] of Object.entries(p.cb || {})) {
      const g = k.split(":")[0];
      games[g] = Math.max(games[g] || 0, norm(k, s));
    }
    const recent = (p.cr || []).slice(-FORM_N);
    const form = recent.length ? recent.reduce((a, [g, b, s]) => a + norm(`${g}:${b}`, s), 0) / recent.length : 0;
    const gamePts = Object.values(games).reduce((a, v) => a + 1000 * v, 0);
    const pts = Math.round((gamePts + 2000 * form) * 10) / 10;
    return { pid: p.pid, name: p.name, avatar: p.avatar, club: !!p.club, pub: p.pub || null, pts, games: Object.keys(games).length, q: n0(p.cq), form: Math.round(form * 1000) / 10 };
  }).filter((r) => r.q > 0);
  rows.sort((a, b) => b.pts - a.pts || b.q - a.q || String(a.name).localeCompare(String(b.name)));
  rows.forEach((r, i) => { r.rank = i + 1; });
  return { rows, refs };
}

/** Similar names ("Ravi Kumar" / "ravi kumar2" / "Ravi K"). */
function normName(s) { return String(s || "").toLowerCase().replace(/[^a-z]/g, ""); }
function lev(a, b) {
  if (Math.abs(a.length - b.length) > 3) return 9;
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}
function similarNames(a, b) {
  const x = normName(a), y = normName(b);
  if (x.length < 3 || y.length < 3) return false;
  return x === y || (Math.min(x.length, y.length) >= 5 && lev(x, y) <= 2) || (x.length >= 6 && y.startsWith(x)) || (y.length >= 6 && x.startsWith(y));
}

/**
 * Red flags from a player's round log (newest last) for the admin page.
 * Returns [{ code, level: "high" | "medium" | "low", text, n }].
 */
function flagsFor(rounds, extra = {}) {
  const out = [];
  const add = (code, level, text, n) => out.push({ code, level, text, n: n || 0 });
  const recent = rounds.slice(-200);
  // scores that are too perfect: long runs of 3 stars with no fillers and full content marks
  let run = 0, bestRun = 0;
  for (const r of recent) {
    const perfect = n0(r.stars) === 3 && n0(r.fillers) === 0 && (n0(r.cs) >= 85 || n0(r.cs) < 0);
    run = perfect ? run + 1 : 0;
    bestRun = Math.max(bestRun, run);
  }
  if (bestRun >= 5) add("perfect", bestRun >= 8 ? "high" : "medium", `${bestRun} perfect rounds in a row (3 stars, no fillers)`, bestRun);
  // sudden jumps against the player's own history in the same game
  const byGame = {};
  let jumps = 0;
  for (const r of recent) {
    const k = `${r.game}:${r.boss ? "b" : r.diff || 1}`;
    const h = byGame[k] || (byGame[k] = []);
    if (h.length >= 5) {
      const med = quantile(h.slice(-8), 0.5);
      if (med > 0 && n0(r.score) > 2.2 * med) jumps++;
    }
    h.push(n0(r.score));
  }
  if (jumps) add("jump", jumps >= 3 ? "high" : "medium", `${jumps} sudden jump${jumps > 1 ? "s" : ""} in score compared with their own history`, jumps);
  // identical numbers repeated
  const seen = {};
  let repeats = 0;
  for (const r of recent) {
    const k = `${r.game}|${r.score}|${r.secs}|${r.speakSec}|${r.stars}`;
    seen[k] = (seen[k] || 0) + 1;
    if (seen[k] === 3) repeats++;
  }
  if (repeats) add("repeat", "high", `The same numbers (game, score, length, speaking time) repeated 3+ times`, repeats);
  // impossible timing (overlapping rounds, too many an hour)
  const timing = recent.filter((r) => r.flag === "overlap" || r.flag === "rate").length;
  if (timing) add("timing", timing >= 3 ? "high" : "medium", `${timing} round${timing > 1 ? "s" : ""} with impossible timing (overlapping or too many an hour)`, timing);
  // many rounds that didn't qualify
  const last20 = recent.slice(-20);
  const nq = last20.filter((r) => !r.q).length;
  if (last20.length >= 10 && nq / last20.length > 0.6) add("nonq", "medium", `${nq} of their last ${last20.length} rounds didn't qualify`, nq);
  // serious reasons
  const count = (code) => recent.filter((r) => (r.why || []).includes(code)).length;
  for (const [code, level] of [["badsig", "high"], ["key-signature", "high"], ["rooted", "high"], ["debugger", "high"], ["emulator", "high"], ["clock", "medium"], ["replay", "high"], ["unlocked", "medium"]]) {
    const n = count(code);
    if (n) add(code, level, `${REASONS[code]} (${n} round${n > 1 ? "s" : ""})`, n);
  }
  const ai = recent.filter((r) => (r.notes || []).includes("ai")).length;
  if (ai >= 3) add("ai", "low", `Chatbot-style phrases in ${ai} rounds`, ai);
  if (extra.sharedDevice && extra.sharedDevice.length) add("device", "high", `Same phone as ${extra.sharedDevice.join(", ")}`, extra.sharedDevice.length);
  if (extra.similar && extra.similar.length) add("name", "low", `Name looks like ${extra.similar.join(", ")}`, extra.similar.length);
  return out;
}

module.exports = { judgeRound, contestBoard, flagsFor, similarNames, bucket, REASONS, NOTES, REF, GAMES };
