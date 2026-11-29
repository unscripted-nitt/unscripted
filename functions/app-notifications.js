/**
 * Android app: push notifications and QR attendance.
 *
 * Added for the Unscripted Android app. Nothing here changes the website:
 * these functions only react to data the website already writes (or to the
 * app-only collections deviceTokens, kudos and attendanceCheckins) and send
 * phone notifications through Firebase Cloud Messaging.
 *
 * Messages are sent as data-only, high-priority FCM messages. The app
 * decides what to show, so it can keep to "at most one notification a day"
 * (chat messages excepted) and pick the most important one.
 *
 * Loaded from index.js:  Object.assign(exports, require("./app-notifications"));
 */
const { onDocumentCreated, onDocumentWritten } = require("firebase-functions/v2/firestore");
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

/** Sends a data-only message to every device of these users; removes dead tokens. */
async function sendTo(uids, data) {
  const targets = await tokensFor(uids);
  if (!targets.length) return 0;
  const payload = {};
  for (const [k, v] of Object.entries(data)) if (v !== undefined && v !== null) payload[k] = String(v).slice(0, 1000);
  let sent = 0;
  for (let i = 0; i < targets.length; i += 500) {
    const batch = targets.slice(i, i + 500);
    const res = await admin.messaging().sendEachForMulticast({
      tokens: batch.map((t) => t.token),
      data: payload,
      android: { priority: "high", ttl: 6 * 60 * 60 * 1000 },
    });
    sent += res.successCount;
    const dead = [];
    res.responses.forEach((r, k) => {
      const code = r.error && r.error.code;
      if (code === "messaging/registration-token-not-registered" || code === "messaging/invalid-registration-token") dead.push(batch[k].ref.delete());
    });
    await Promise.all(dead);
  }
  return sent;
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

// ── 6. QR attendance ───────────────────────────────────────────────────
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
