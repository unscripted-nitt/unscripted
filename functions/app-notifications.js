/**
 * Android app: push notifications and QR attendance.
 *
 * Added for the Unscripted Android app. Nothing here changes the website:
 * these functions only react to data the website already writes (or to the
 * app-only collections deviceTokens, kudos and attendanceCheckins) and send
 * phone notifications through Firebase Cloud Messaging.
 *
 * Notifications are sent as normal FCM notifications, so Android shows them
 * even when the app is closed. The meet reminders also run here
 * (appReminders, hourly), so they don't depend on the phone keeping the app
 * alive in the background. There is no daily limit.
 *
 * Loaded from index.js:  Object.assign(exports, require("./app-notifications"));
 */
const { onDocumentCreated, onDocumentWritten } = require("firebase-functions/v2/firestore");
const { onSchedule } = require("firebase-functions/v2/scheduler");
const admin = require("firebase-admin");
const { FieldValue } = require("firebase-admin/firestore");

const db = admin.firestore();

// ── helpers ─────────────────────────────────────────────────────────────

/** All FCM tokens registered by the app for these users. */
async function tokensFor(uids) {
  const unique = [...new Set(uids.filter(Boolean))];
  const out = [];
  for (let i = 0; i < unique.length; i += 30) {
    const chunk = unique.slice(i, i + 30);
    const snaps = await Promise.all(chunk.map((uid) => db.collection(`deviceTokens/${uid}/tokens`).get()));
    snaps.forEach((snap, k) => snap.forEach((d) => {
      const token = d.get("token");
      if (typeof token === "string" && token) out.push({ uid: chunk[k], token, ref: d.ref });
    }));
  }
  return out;
}

// ── helpers for reminders ──────────────────────────────────────────────
const IST = 5.5 * 3600 * 1000;
const DAY = 24 * 3600 * 1000;
const istDay = (ms) => new Date(ms + IST).toISOString().slice(0, 10);
const toMs = (v) => (v && v.toMillis ? v.toMillis() : v && v.toDate ? v.toDate().getTime() : v ? new Date(v).getTime() || 0 : 0);

let eventsCache = null;
async function allEvents(fresh) {
  if (!fresh && eventsCache && Date.now() - eventsCache.at < 60000) return eventsCache.list;
  const snap = await db.collection("events").get();
  const list = snap.docs.map((d) => ({ id: d.id, ...d.data(), _ms: toMs(d.get("date")) }));
  eventsCache = { at: Date.now(), list };
  return list;
}
const rolesOf = (ev, uid) => (Array.isArray(ev.rolesDisplay) ? ev.rolesDisplay : []).filter((r) => r && r.uid === uid && r.role).map((r) => r.role);

/** Same rule as the website's attendance streak. */
function streakOf(uid, events, now = Date.now()) {
  const list = events.filter((e) => e._ms && e._ms <= now && !(e.ineligible || []).includes(uid)).sort((a, b) => b._ms - a._ms);
  let n = 0;
  for (const e of list) { if ((e.attended || []).includes(uid)) n++; else break; }
  return n;
}
function nextMeet(events) {
  return events.filter(isUpcoming).sort((a, b) => a._ms - b._ms)[0] || null;
}
const CHANNEL = { chat: "chat", meet: "reminders", eve: "reminders" };

/**
 * Sends a notification to every device of these users and removes dead
 * tokens. extraState is saved to appNotifyState/{uid} (reminder bookkeeping).
 * Returns the uids that were sent to.
 */
async function sendTo(uids, data, extraState) {
  const kind = data.kind || "club";
  const allowed = [...new Set(uids.filter(Boolean))];
  if (!allowed.length) return [];
  const targets = await tokensFor(allowed);
  if (!targets.length) return [];
  const payload = {};
  for (const [k, v] of Object.entries(data)) if (v !== undefined && v !== null) payload[k] = String(v).slice(0, 1000);
  const title = payload.title || "Unscripted";
  const body = payload.body || "";
  const reached = new Set();
  for (let i = 0; i < targets.length; i += 500) {
    const batch = targets.slice(i, i + 500);
    const res = await admin.messaging().sendEachForMulticast({
      tokens: batch.map((t) => t.token),
      data: payload,
      notification: { title, body },
      android: {
        priority: "high",
        ttl: 6 * 60 * 60 * 1000,
        notification: {
          channelId: CHANNEL[kind] || "club",
          icon: "ic_stat_unscripted",
          color: "#FF570E",
          defaultSound: true,
        },
      },
    });
    const dead = [];
    res.responses.forEach((r, k) => {
      if (r.success !== false && !r.error) reached.add(batch[k].uid);
      const code = r.error && r.error.code;
      if (code === "messaging/registration-token-not-registered" || code === "messaging/invalid-registration-token") dead.push(batch[k].ref.delete());
    });
    await Promise.all(dead);
  }
  const done = [...reached];
  if (extraState) await Promise.all(done.map((uid) => db.doc(`appNotifyState/${uid}`).set(extraState, { merge: true })));
  return done;
}

async function activeMemberUids() {
  const snap = await db.collection("users").get();
  return snap.docs.filter((d) => d.get("isActive") !== false).map((d) => d.id);
}

const clip = (s, n = 160) => { s = String(s || "").replace(/\s+/g, " ").trim(); return s.length > n ? s.slice(0, n - 1) + "…" : s; };

function isUpcoming(ev) {
  if (!ev) return false;
  const d = ev.date && ev.date.toDate ? ev.date.toDate() : (ev.date ? new Date(ev.date) : null);
  // Upcoming for the whole event day in IST, like the website.
  if (d && !isNaN(d)) {
    const IST = 5.5 * 3600 * 1000;
    const ist = new Date(d.getTime() + IST);
    const end = Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate() + 1) - IST;
    if (Date.now() >= end) return false;
  }
  return ev.type === "upcoming" || ev.isActive === true;
}

// ── 1. Announcements, personal messages and chat @mentions ─────────────
// The website writes these to notifications/{id}; mentions are personal
// notifications titled "<name> mentioned you in Live Chat".
exports.appPushNotification = onDocumentCreated("notifications/{id}", async (event) => {
  const n = event.data && event.data.data();
  if (!n) return;
  if (n.type === "common") {
    await sendTo(await activeMemberUids(), { kind: "announce", title: clip(n.title, 80) || "Club announcement", body: clip(n.body), section: "notifications", id: event.params.id });
  } else if (n.type === "personal" && n.targetUid) {
    const mention = /mentioned you in Live Chat$/.test(String(n.title || ""));
    await sendTo([n.targetUid], {
      kind: mention ? "chat" : "personal",
      title: clip(n.title, 80) || "New message",
      body: clip(n.body),
      section: mention ? "chat" : "notifications",
      id: event.params.id,
    });
  }
});

// ── 2. Roster updates ──────────────────────────────────────────────────
// When roles for an upcoming meet change, tell members about roles that are newly theirs.
exports.appPushRoster = onDocumentWritten("events/{id}", async (event) => {
  const before = event.data.before.exists ? event.data.before.data() : {};
  const after = event.data.after.exists ? event.data.after.data() : null;
  if (!after || !isUpcoming(after)) return;
  const oldRoles = before.roles || {};
  const newRoles = after.roles || {};
  const display = Array.isArray(after.rolesDisplay) ? after.rolesDisplay : [];
  const byUid = {};
  for (const [key, uid] of Object.entries(newRoles)) {
    if (!uid || oldRoles[key] === uid) continue;
    const label = (display.find((r) => r && r.uid === uid && r.role) || {}).role || key;
    (byUid[uid] = byUid[uid] || []).push(label);
  }
  await Promise.all(Object.entries(byUid).map(([uid, labels]) => sendTo([uid], {
    kind: "roster",
    title: `You're ${labels.join(" & ")} at ${clip(after.title, 60) || "the next meet"}`,
    body: "Tap to see the full roster.",
    section: "progress",
    eventId: event.params.id,
  })));
});

// ── 3. Voting is open ──────────────────────────────────────────────────
exports.appPushVoting = onDocumentWritten("votingSessions/{id}", async (event) => {
  const wasActive = event.data.before.exists && event.data.before.get("active") === true;
  const isActive = event.data.after.exists && event.data.after.get("active") === true;
  if (!isActive || wasActive) return;
  const s = event.data.after.data();
  await sendTo(await activeMemberUids(), {
    kind: "voting",
    title: "Voting is open 🗳️",
    body: clip(`Vote for the best performers${s.eventTitle ? " of " + s.eventTitle : ""}.`),
    section: "voting",
  });
});

// ── 4. Kudos (app-only collection) ─────────────────────────────────────
exports.appPushKudos = onDocumentCreated("kudos/{id}", async (event) => {
  const k = event.data && event.data.data();
  if (!k || !k.toUid) return;
  await sendTo([k.toUid], { kind: "kudos", title: `${clip(k.fromName, 40) || "A member"} sent you kudos 🎉`, body: clip(k.message), section: "kudos" });
});

// ── 5. New feedback on your speech ─────────────────────────────────────
exports.appPushFeedback = onDocumentCreated("feedback/{id}", async (event) => {
  const f = event.data && event.data.data();
  if (!f || !f.speakerUid || f.speakerUid === f.giverUid) return;
  await sendTo([f.speakerUid], { kind: "feedback", title: "New feedback on your speech", body: "See how your scores are trending.", section: "analysis" });
});

// ── 6. Reminders (hourly, India time) ──────────────────────────────────
//  meet day, ~an hour before start → "<meet> starts at 5:30 PM": tap = phone on vibrate
//  7 PM the day before           → "Your role tomorrow: Speaker 1" / "Don't break your 5-meet streak!"
//  6 PM                           → mentor check-in, every two weeks
//  10 AM on the 1st–3rd           → month in review
// Each is sent once per meet / fortnight / month (tracked in appNotifyState).
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
function startOf(ev, defaultTime) {
  const t = /^\d{1,2}:\d{2}$/.test(ev.startTime || "") ? ev.startTime : defaultTime;
  const [h, m] = t.split(":").map(Number);
  const ist = new Date(ev._ms + IST);
  return Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate(), h, m) - IST;
}
function timeLabel(ms) {
  const d = new Date(ms + IST);
  let h = d.getUTCHours(); const m = d.getUTCMinutes();
  const ap = h >= 12 ? "PM" : "AM"; h = h % 12 || 12;
  return m ? `${h}:${String(m).padStart(2, "0")} ${ap}` : `${h} ${ap}`;
}

async function statesOf(users) {
  const snaps = await Promise.all(users.map((u) => db.doc(`appNotifyState/${u.id}`).get()));
  const out = {};
  users.forEach((u, i) => { out[u.id] = snaps[i].exists ? snaps[i].data() : {}; });
  return out;
}

async function runReminders(now = Date.now()) {
  const ist = new Date(now + IST);
  const hour = ist.getUTCHours();
  const events = await allEvents(true);
  const settingsSnap = await db.doc("settings/app").get();
  const st = settingsSnap.exists ? settingsSnap.data() : {};
  const defaultTime = /^\d{1,2}:\d{2}$/.test(st.defaultMeetTime || "") ? st.defaultMeetTime : "17:30";
  const usersSnap = await db.collection("users").get();
  const users = usersSnap.docs.filter((d) => d.get("isActive") !== false).map((d) => ({ id: d.id, ...d.data() }));
  const upcoming = events.filter(isUpcoming).sort((a, b) => a._ms - b._ms);
  const sent = { meet: 0, eve: 0, mentor: 0, review: 0 };

  // Meet day: about an hour before it starts (the hourly run inside start-90 … start-30 min).
  for (const ev of upcoming.filter((e) => istDay(e._ms) === istDay(now))) {
    const start = startOf(ev, defaultTime);
    if (now < start - 90 * 60000 || now >= start - 30 * 60000) continue;
    const title = `${clip(ev.title, 50) || "The meet"} starts at ${timeLabel(start)}`;
    const done = await statesOf(users);
    const groups = new Map();
    for (const u of users) {
      if ((ev.ineligible || []).includes(u.id) || done[u.id].meetFor === ev.id) continue;
      const roles = rolesOf(ev, u.id);
      const body = roles.length ? `You're ${roles.join(" & ")}. Tap to put your phone on vibrate.` : "Tap to put your phone on vibrate before it begins.";
      if (!groups.has(body)) groups.set(body, []);
      groups.get(body).push(u.id);
    }
    for (const [body, ids] of groups) sent.meet += (await sendTo(ids, { kind: "meet", title, body, section: "silence" }, { meetFor: ev.id })).length;
  }

  // The evening before.
  if (hour === 19) {
    for (const ev of upcoming.filter((e) => istDay(e._ms) === istDay(now + DAY))) {
      const when = `${clip(ev.title, 50) || "The meet"} · tomorrow ${timeLabel(startOf(ev, defaultTime))}`;
      const done = await statesOf(users);
      const groups = new Map();
      for (const u of users) {
        if (done[u.id].eveFor === ev.id) continue;
        const roles = rolesOf(ev, u.id);
        const streak = roles.length ? 0 : streakOf(u.id, events, now);
        const title = roles.length ? `Your role tomorrow: ${roles.join(" & ")}` : streak >= 3 ? `Don't break your ${streak}-meet streak! 🔥` : null;
        if (!title) continue;
        const body = roles.length ? `${when}. Tap to prepare.` : `${when}.`;
        const k = title + "\n" + body;
        if (!groups.has(k)) groups.set(k, { title, body, ids: [] });
        groups.get(k).ids.push(u.id);
      }
      for (const g of groups.values()) sent.eve += (await sendTo(g.ids, { kind: "eve", title: g.title, body: g.body, section: "progress" }, { eveFor: ev.id })).length;
    }
  }

  // Mentor check-in every two weeks.
  if (hour === 18) {
    const byId = Object.fromEntries(users.map((u) => [u.id, u]));
    const mentees = users.filter((u) => u.mentor && byId[u.mentor]);
    const states = await Promise.all(mentees.map((u) => db.doc(`appNotifyState/${u.id}`).get()));
    const groups = new Map();
    mentees.forEach((u, i) => {
      const s = states[i].exists ? states[i].data() : {};
      if (now - Number(s.mentorAt || 0) < 14 * DAY) return;
      const name = clip(byId[u.mentor].name, 40) || "your mentor";
      if (!groups.has(name)) groups.set(name, []);
      groups.get(name).push(u.id);
    });
    for (const [name, ids] of groups) {
      sent.mentor += (await sendTo(ids, { kind: "mentor", title: `Check in with ${name}`, body: "It's been two weeks. A quick hello keeps your speeches on track.", section: "mentorship" }, { mentorAt: now })).length;
    }
  }

  // Month in review, 10 AM on the 1st (retried on the 2nd and 3rd if the day was taken).
  if (hour === 10 && ist.getUTCDate() <= 3) {
    const prev = new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth() - 1, 1));
    const key = `${prev.getUTCFullYear()}-${prev.getUTCMonth() + 1}`;
    const states = await Promise.all(users.map((u) => db.doc(`appNotifyState/${u.id}`).get()));
    const due = users.filter((u, i) => !(states[i].exists && states[i].data().reviewMonth === key)).map((u) => u.id);
    sent.review += (await sendTo(due, { kind: "review", title: `Your ${MONTHS[prev.getUTCMonth()]} in review is ready 🎉`, body: "Speeches, roles and awards. Tap to see it and share.", section: "review" }, { reviewMonth: key })).length;
  }
  return sent;
}
exports.appReminders = onSchedule({ schedule: "0 * * * *", timeZone: "Asia/Kolkata", timeoutSeconds: 300 }, async () => { await runReminders(); });
exports._runReminders = runReminders; // for tests only
exports._clearCache = () => { eventsCache = null; };

// ── Test notification (App settings → Test notifications) ──────────────
// The app writes pushTests/{id} {uid, createdAt, delay}; this sends a test to
// every phone of that member and writes back exactly what happened, so the app
// can show which step is broken.
exports.appPushTest = onDocumentCreated("pushTests/{id}", async (event) => {
  const t = event.data && event.data.data();
  if (!t || !t.uid) return;
  const ref = event.data.ref;
  const delay = Math.max(0, Math.min(30, Number(t.delay) || 0));
  try {
    const targets = await tokensFor([t.uid]);
    if (!targets.length) { await ref.set({ status: "no-devices", devices: 0 }, { merge: true }); return; }
    if (delay) await new Promise((r) => setTimeout(r, delay * 1000));
    const res = await admin.messaging().sendEachForMulticast({
      tokens: targets.map((x) => x.token),
      data: { kind: "test", title: "Notifications work ✅", body: "This is how club notifications will look.", section: "progress" },
      notification: { title: "Notifications work ✅", body: "This is how club notifications will look." },
      android: { priority: "high", ttl: 600000, notification: { channelId: "chat", icon: "ic_stat_unscripted", color: "#FF570E", defaultSound: true } },
    });
    const errors = res.responses.filter((r) => r.error).map((r) => `${r.error.code}: ${String(r.error.message || "").slice(0, 120)}`);
    await Promise.all(res.responses.map((r, k) => {
      const code = r.error && r.error.code;
      return code === "messaging/registration-token-not-registered" || code === "messaging/invalid-registration-token" ? targets[k].ref.delete() : null;
    }));
    await ref.set({ status: res.successCount ? "sent" : "failed", devices: targets.length, success: res.successCount, errors }, { merge: true });
  } catch (e) {
    await ref.set({ status: "error", errors: [String(e && e.message || e).slice(0, 200)] }, { merge: true });
  }
});

// ── 7. QR attendance ───────────────────────────────────────────────────
// A member scans the admin's QR; the app writes attendanceCheckins/{eventId}_{uid}.
// This checks the code against qrSessions/{eventId} (admin-only) and, if it
// matches and hasn't expired, marks them present exactly like the website's
// "Save Meeting Attendance" does: in events/{id}.attended, out of ineligible.
exports.appQrCheckin = onDocumentCreated("attendanceCheckins/{id}", async (event) => {
  const ref = event.data.ref;
  const c = event.data.data() || {};
  const reject = (why) => ref.set({ status: "rejected", reason: why, checkedAt: FieldValue.serverTimestamp() }, { merge: true });
  if (!c.eventId || !c.uid || event.params.id !== `${c.eventId}_${c.uid}`) return reject("bad request");
  const [session, user, ev] = await Promise.all([
    db.doc(`qrSessions/${c.eventId}`).get(),
    db.doc(`users/${c.uid}`).get(),
    db.doc(`events/${c.eventId}`).get(),
  ]);
  if (!session.exists || !ev.exists) return reject("no active QR for this meet");
  if (!user.exists || user.get("isActive") === false) return reject("not an active member");
  const s = session.data();
  const expires = s.expiresAt && s.expiresAt.toMillis ? s.expiresAt.toMillis() : 0;
  if (s.code !== c.code) return reject("wrong code");
  if (Date.now() > expires) return reject("QR expired");
  await ev.ref.update({ attended: FieldValue.arrayUnion(c.uid), ineligible: FieldValue.arrayRemove(c.uid) });
  await ref.set({ status: "ok", checkedAt: FieldValue.serverTimestamp() }, { merge: true });
});
