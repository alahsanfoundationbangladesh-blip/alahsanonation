// End-to-end flow of the executive member API against an in-memory database.
import test from "node:test";
import assert from "node:assert/strict";
import { createFakeDb } from "./fakeSupabase.mjs";

process.env.EXECUTIVE_AUTH_SECRET = "t".repeat(48);
const { handleExecutiveRequest, setExecutiveDbForTests } = await import("../api/lib/executive.js");

const db = createFakeDb({
  uniques: { executive_members: [["username"], ["mobile"], ["serial_no"]], executive_task_assignments: [["task_id", "member_id"]] },
  defaults: {
    executive_members: { permissions: [], failed_attempts: 0, locked_until: null, extra: {}, login_enabled: true },
    executive_task_assignments: { status: "assigned", progress: 0 },
    executive_messages: { read_at: null, kind: "personal", important: false },
    executive_task_updates: { attachments: [] },
    executive_notices: { published: true, pinned: false },
  },
});
test.beforeEach(() => db.resetRateLimits());
setExecutiveDbForTests(db);

let ipCounter = 0;
async function call(action, { method = "POST", body, token, admin = false } = {}) {
  let out;
  await handleExecutiveRequest({
    action, method,
    parseBody: async () => body || {},
    getHeader: (name) => (name === "authorization" && token ? `Bearer ${token}` : name === "user-agent" ? "node-test" : ""),
    ip: `10.0.0.${(ipCounter += 1) % 250}`,
    send: (data, status = 200) => { out = { status, data }; },
    verifyAdmin: async () => (admin ? { ok: true, email: "admin@example.org" } : { ok: false, error: "no admin" }),
  });
  return out;
}
const adminOp = (body) => call("exec-admin", { body, admin: true });

let memberId; let creds; let session;

test("non-admin cannot create members", async () => {
  const res = await call("exec-admin", { body: { op: "member-create" } });
  assert.equal(res.status, 401);
});

test("admin creates a member and receives a one-time temporary password", async () => {
  const res = await adminOp({ op: "member-create", serialNo: "১", username: "Rahim.01", fullName: "মোঃ রহিম", fatherName: "করিম উদ্দিন", mobile: "01711000001", area: "মিরপুর", address: "মিরপুর ১০, ঢাকা", designation: "সভাপতি", committee: "কেন্দ্রীয় কমিটি", termLabel: "২০২৬–২০২৭" });
  assert.equal(res.status, 200, JSON.stringify(res.data));
  creds = res.data.credentials;
  memberId = res.data.member.id;
  assert.equal(creds.username, "rahim.01");
  assert.match(creds.password, /^[A-Z][a-z]{3}-\d{4}-[a-z0-9]{4}$/);
  const row = db.tables.get("executive_members")[0];
  assert.ok(row.password_hash.startsWith("scrypt$"), "password stored as hash");
  assert.ok(!JSON.stringify(row).includes(creds.password), "plain password never stored");
  assert.equal(row.must_change_password, true);
  assert.equal(res.data.member.password_hash, undefined, "hash never sent to the browser");
});

test("duplicate username is rejected with a clear message", async () => {
  const res = await adminOp({ op: "member-create", serialNo: 2, username: "rahim.01", fullName: "আরেকজন", fatherName: "পিতা", mobile: "01711000002", area: "এলাকা" });
  assert.equal(res.status, 409);
  assert.match(res.data.error, /Username/);
});

test("public directory never exposes mobile, username or password data", async () => {
  const res = await call("exec-public-members", { method: "GET" });
  assert.equal(res.status, 200);
  const text = JSON.stringify(res.data);
  for (const secret of ["01711000001", "rahim.01", "scrypt", "password", "mobile", "username"]) assert.ok(!text.includes(secret), secret);
  assert.equal(res.data.members[0].designation, "সভাপতি");
});

test("old self sign-up endpoints are closed", async () => {
  const res = await call("exec-verify-mobile", { body: { mobile: "01711000001" } });
  assert.equal(res.status, 410);
});

test("wrong password fails and is recorded in login history", async () => {
  const res = await call("exec-login", { body: { username: "rahim.01", password: "Wrong-0000" } });
  assert.equal(res.status, 401);
  const history = db.tables.get("executive_login_history");
  assert.equal(history.at(-1).success, false);
  assert.equal(history.at(-1).reason, "wrong_password");
});

test("first login with the temporary password requires a new password", async () => {
  const res = await call("exec-login", { body: { username: " RAHIM.01 ", password: creds.password } });
  assert.equal(res.status, 200, JSON.stringify(res.data));
  assert.equal(res.data.mustChangePassword, true);
  assert.equal(res.data.token, undefined, "no dashboard session before the password change");

  const reuse = await call("exec-first-password", { body: { changeToken: res.data.changeToken, newPassword: creds.password, confirmPassword: creds.password } });
  assert.equal(reuse.status, 400);
  const weak = await call("exec-first-password", { body: { changeToken: res.data.changeToken, newPassword: "short", confirmPassword: "short" } });
  assert.equal(weak.status, 400);

  const ok = await call("exec-first-password", { body: { changeToken: res.data.changeToken, newPassword: "Amar-Notun-2026", confirmPassword: "Amar-Notun-2026" } });
  assert.equal(ok.status, 200, JSON.stringify(ok.data));
  session = ok.data.token;
  assert.equal(db.tables.get("executive_members")[0].must_change_password, false);

  const replay = await call("exec-first-password", { body: { changeToken: res.data.changeToken, newPassword: "Another-Pass-1", confirmPassword: "Another-Pass-1" } });
  assert.equal(replay.status, 401, "change token cannot be reused");
});

test("temporary password no longer works; own password does", async () => {
  assert.equal((await call("exec-login", { body: { username: "rahim.01", password: creds.password } })).status, 401);
  const res = await call("exec-login", { body: { username: "rahim.01", password: "Amar-Notun-2026" } });
  assert.equal(res.status, 200);
  assert.ok(res.data.token);
  assert.equal(res.data.member.username, "rahim.01");
  session = res.data.token;
});

test("member dashboard shows own profile; admin task arrives with notification", async () => {
  const task = await adminOp({ op: "task-create", title: "ত্রাণ বিতরণ তালিকা", memberIds: [memberId], priority: "high", dueDate: "2026-12-31" });
  assert.equal(task.status, 200, JSON.stringify(task.data));
  const me = await call("exec-me", { method: "GET", token: session });
  assert.equal(me.status, 200);
  assert.equal(me.data.member.address, "মিরপুর ১০, ঢাকা");
  assert.equal(me.data.tasks.length, 1);
  assert.equal(me.data.messages.at(-1).kind, "task");
});

test("member can decline a new task with a reason", async () => {
  const me = await call("exec-me", { method: "GET", token: session });
  const assignmentId = me.data.tasks[0].id;
  assert.equal((await call("exec-member", { token: session, body: { op: "task-decline", assignmentId, reason: "" } })).status, 400);
  const res = await call("exec-member", { token: session, body: { op: "task-decline", assignmentId, reason: "ওই দিন জেলার বাইরে থাকব" } });
  assert.equal(res.status, 200, JSON.stringify(res.data));
  const after = await call("exec-me", { method: "GET", token: session });
  assert.equal(after.data.tasks[0].status, "declined");
  assert.equal((await call("exec-member", { token: session, body: { op: "task-accept", assignmentId } })).status, 409);
});

test("member sends a complaint; admin sends a reminder to selected members", async () => {
  const sent = await call("exec-member", { token: session, body: { op: "send-message", kind: "complaint", body: "অভিযোগ" } });
  assert.equal(sent.status, 200);
  assert.equal(db.tables.get("executive_messages").at(-1).kind, "complaint");
  const reminder = await adminOp({ op: "reminder-send", memberIds: [memberId], body: "এই সপ্তাহের রিপোর্ট জমা দিন" });
  assert.equal(reminder.status, 200, JSON.stringify(reminder.data));
  assert.equal(db.tables.get("executive_messages").at(-1).kind, "reminder");
});

test("member cannot call admin actions", async () => {
  const res = await call("exec-admin", { token: session, body: { op: "member-create", serialNo: 9, username: "hacker", fullName: "হ্যাকার", fatherName: "পিতা", mobile: "01711000009", area: "এলাকা" } });
  assert.equal(res.status, 401);
});

test("admin sees login history and activity for a member", async () => {
  const res = await adminOp({ op: "member-activity", id: memberId });
  assert.equal(res.status, 200);
  assert.ok(res.data.logins.some((l) => l.success));
  assert.ok(res.data.logins.some((l) => !l.success));
  assert.ok(res.data.activity.some((a) => a.action === "task.declined"));
});

test("password reset logs the member out and forces a new password", async () => {
  const reset = await adminOp({ op: "member-reset-password", id: memberId });
  assert.equal(reset.status, 200);
  assert.equal((await call("exec-me", { method: "GET", token: session })).status, 401, "old session revoked");
  const login = await call("exec-login", { body: { username: "rahim.01", password: reset.data.credentials.password } });
  assert.equal(login.data.mustChangePassword, true);
});

test("suspended and inactive members cannot log in; reactivation works", async () => {
  const reset = await adminOp({ op: "member-reset-password", id: memberId });
  const first = await call("exec-login", { body: { username: "rahim.01", password: reset.data.credentials.password } });
  const done = await call("exec-first-password", { body: { changeToken: first.data.changeToken, newPassword: "Abar-Notun-77", confirmPassword: "Abar-Notun-77" } });
  session = done.data.token;

  assert.equal((await adminOp({ op: "member-set-status", id: memberId, status: "suspended", reason: "তদন্ত চলছে" })).status, 200);
  assert.equal((await call("exec-me", { method: "GET", token: session })).status, 401);
  const blocked = await call("exec-login", { body: { username: "rahim.01", password: "Abar-Notun-77" } });
  assert.equal(blocked.status, 403);
  assert.equal(blocked.data.code, "suspended");

  assert.equal((await adminOp({ op: "member-set-status", id: memberId, status: "inactive" })).status, 200);
  assert.equal((await call("exec-login", { body: { username: "rahim.01", password: "Abar-Notun-77" } })).data.code, "inactive");

  assert.equal((await adminOp({ op: "member-set-status", id: memberId, status: "active" })).status, 200);
  assert.equal((await call("exec-login", { body: { username: "rahim.01", password: "Abar-Notun-77" } })).status, 200);
});

test("five wrong passwords lock the account for 30 minutes", async () => {
  for (let i = 0; i < 5; i += 1) await call("exec-login", { body: { username: "rahim.01", password: `Wrong-${i}000` } });
  const res = await call("exec-login", { body: { username: "rahim.01", password: "Abar-Notun-77" } });
  assert.equal(res.status, 423);
  assert.equal((await adminOp({ op: "member-unlock", id: memberId })).status, 200);
});

test("expired temporary password is refused", async () => {
  const reset = await adminOp({ op: "member-reset-password", id: memberId });
  db.tables.get("executive_members")[0].temp_password_expires_at = new Date(Date.now() - 1000).toISOString();
  const res = await call("exec-login", { body: { username: "rahim.01", password: reset.data.credentials.password } });
  assert.equal(res.status, 403);
  assert.equal(res.data.code, "temp_expired");
});

test("audit log records the important actions", async () => {
  const actions = new Set(db.tables.get("executive_audit_log").map((r) => r.action));
  for (const a of ["member.created", "member.first_login", "member.first_password_set", "member.password_reset", "member.status_suspended", "member.status_active", "task.declined", "message.reminder_sent", "member.login_failed"]) {
    assert.ok(actions.has(a), a);
  }
});
