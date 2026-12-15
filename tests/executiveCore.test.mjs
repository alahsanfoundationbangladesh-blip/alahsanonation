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
