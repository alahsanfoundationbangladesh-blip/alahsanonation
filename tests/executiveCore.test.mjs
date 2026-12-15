import test from "node:test";
import assert from "node:assert/strict";
import {
  normalizeMobile, identityMatches, hashPassword, verifyPassword, signToken, verifyToken,
  generateActivationCode, hashActivationCode, activationCodeMatches, parseDataUrl, safeFileName,
} from "../api/lib/executiveCore.js";

const SECRET = "x".repeat(40);

test("mobile normalisation accepts Bangla digits and country code", () => {
  assert.equal(normalizeMobile("০১৭১১০০০০০১"), "01711000001");
  assert.equal(normalizeMobile("+880 1711-000001"), "01711000001");
  assert.equal(normalizeMobile("8801711000001"), "01711000001");
  assert.equal(normalizeMobile("12345"), null);
  assert.equal(normalizeMobile("02711000001"), null);
});

test("identity match tolerates common spelling variants only", () => {
  assert.ok(identityMatches("মোঃ রহিম উদ্দিন", "মো. রহিম উদ্দিন"));
  assert.ok(identityMatches("Md. Karim", "md karim"));
  assert.ok(!identityMatches("মোঃ রহিম উদ্দিন", "মোঃ করিম উদ্দিন"));
});

test("password hashing and verification", async () => {
  const hash = await hashPassword("safePass123");
  assert.notEqual(hash, "safePass123");
  assert.ok(await verifyPassword("safePass123", hash));
  assert.ok(!(await verifyPassword("wrongPass123", hash)));
});

test("tokens are signed, typed and expire", () => {
  const token = signToken({ t: "s", sub: "abc" }, 60, SECRET);
  assert.equal(verifyToken(token, "s", SECRET).sub, "abc");
  assert.equal(verifyToken(token, "s", "y".repeat(40)), null);
  assert.equal(verifyToken(signToken({ t: "s" }, -1, SECRET), "s", SECRET), null);
  assert.equal(verifyToken(token, "v", SECRET), null);
  const [h, , s] = token.split(".");
  const forged = `${h}.${Buffer.from(JSON.stringify({ t: "s", sub: "evil", exp: 9e9 })).toString("base64url")}.${s}`;
  assert.equal(verifyToken(forged, "s", SECRET), null);
});

test("activation codes are bound to the member", () => {
  const code = generateActivationCode();
  const hash = hashActivationCode("member-1", code, SECRET);
  assert.ok(activationCodeMatches("member-1", code.toLowerCase(), hash, SECRET));
  assert.ok(!activationCodeMatches("member-2", code, hash, SECRET));
});

test("attachments are checked by content, not just declared type", () => {
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
  assert.equal(parseDataUrl(`data:image/png;base64,${png.toString("base64")}`).error, undefined);
  assert.ok(parseDataUrl(`data:image/png;base64,${Buffer.from("<script>alert(1)</script>").toString("base64")}`).error);
  assert.equal(safeFileName("ছবি.png"), "ছবি.png");
  assert.ok(!safeFileName("../../etc/passwd").includes("/"));
});

// ---- v2: usernames, temporary passwords, analytics ----
import { normalizeUsername, generateTempPassword, passwordProblemFor } from "../api/lib/executiveCore.js";
import { computeExecutiveStats, lastMonths } from "../src/components/executive/executiveStats.js";

test("usernames are normalised and validated", () => {
  assert.equal(normalizeUsername("  Rahim.01 "), "rahim.01");
  assert.equal(normalizeUsername("ab"), null);
  assert.equal(normalizeUsername("রহিম"), null);
  assert.equal(normalizeUsername(".start"), null);
  assert.equal(normalizeUsername("member১২"), "member12");
});

test("temporary passwords are random, readable and pass the password policy", () => {
  const seen = new Set();
  for (let i = 0; i < 200; i += 1) {
    const p = generateTempPassword();
    assert.match(p, /^[A-Z][a-z]{3}-[2-9]{4}-[a-z2-9]{4}$/);
    assert.ok(!/[O0Il1]/.test(p));
    assert.equal(passwordProblemFor(p, { mobile: "01711000001", username: "rahim" }), null);
    seen.add(p);
  }
  assert.equal(seen.size, 200);
  assert.ok(passwordProblemFor("rahim2026x", { username: "rahim" }));
});

test("analytics counts members, tasks and monthly activity", () => {
  const now = new Date("2026-12-15T06:00:00Z");
  const data = {
    members: [
      { id: "a", serial_no: 1, full_name: "A", status: "active", created_at: "2026-12-01T00:00:00Z" },
      { id: "b", serial_no: 2, full_name: "B", status: "inactive", created_at: "2026-01-01T00:00:00Z" },
      { id: "c", serial_no: 3, full_name: "C", status: "suspended", created_at: "2026-01-01T00:00:00Z" },
    ],
    tasks: [{ id: "t1" }, { id: "t2" }],
    assignments: [
      { member_id: "a", status: "completed", completed_at: "2026-12-10T00:00:00Z" },
      { member_id: "a", status: "in_progress", due_date: "2026-12-01" },
      { member_id: "b", status: "declined" },
    ],
    reports: [{ member_id: "a", created_at: "2026-11-03T00:00:00Z", status: "submitted" }],
    taskUpdates: [{ author_type: "member", created_at: "2026-12-02T00:00:00Z" }],
    loginHistory: [{ member_id: "a", success: true, created_at: "2026-12-14T00:00:00Z" }, { member_id: "a", success: false, created_at: "2026-12-14T00:00:00Z" }],
    messages: [],
  };
  const s = computeExecutiveStats(data, { now });
  assert.deepEqual([s.totals.members, s.totals.active, s.totals.inactive, s.totals.suspended, s.totals.newMembers], [3, 1, 1, 1, 1]);
  assert.deepEqual([s.totals.completed, s.totals.ongoing, s.totals.declined, s.totals.overdue, s.totals.assignedMembers], [1, 1, 1, 1, 1]);
  assert.deepEqual(lastMonths(3, now), ["2026-10", "2026-11", "2026-12"]);
  const dec = s.monthly.at(-1);
  assert.deepEqual([dec.completed, dec.updates, dec.logins], [1, 1, 1]);
  assert.equal(s.monthly.at(-2).reports, 1);
  assert.equal(s.perMember[0].completionRate, 50);
  assert.equal(s.perMember[1].completionRate, 0);
});
