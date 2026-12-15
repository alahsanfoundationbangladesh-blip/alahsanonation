// Pure helpers for the Executive Member system (no database access).
// Kept separate so they can be unit-tested without Supabase.
import crypto from "crypto";

const BN_DIGITS = "০১২৩৪৫৬৭৮৯";

export function toAsciiDigits(value) {
  return String(value ?? "").replace(/[০-৯]/g, (d) => String(BN_DIGITS.indexOf(d)));
}

// Bangladeshi mobile number -> canonical 01XXXXXXXXX, or null.
export function normalizeMobile(raw) {
  let digits = toAsciiDigits(raw).replace(/\D/g, "");
  if (digits.length === 13 && digits.startsWith("880")) digits = digits.slice(2);
  else if (digits.length === 12 && digits.startsWith("88")) digits = digits.slice(2);
  if (digits.length === 10 && digits.startsWith("1")) digits = `0${digits}`;
  return /^01[3-9]\d{8}$/.test(digits) ? digits : null;
}

// Tolerant comparison of names / areas typed by members.
export function normalizeIdentity(value) {
  return toAsciiDigits(String(value ?? "").normalize("NFC"))
    .replace(/[\u200b-\u200d\ufeff]/g, "")
    .toLowerCase()
    .replace(/ঃ/g, "")
    .replace(/[.,'"`’‘“”\-_()[\]{}:;।!?/\\]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function identityMatches(stored, typed) {
  const a = normalizeIdentity(stored);
  const b = normalizeIdentity(typed);
  if (!a || !b) return false;
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && crypto.timingSafeEqual(left, right);
}

export function maskMobile(mobile) {
  const m = String(mobile || "");
  return m.length === 11 ? `${m.slice(0, 3)}*****${m.slice(-3)}` : "";
}

// ---------- secrets & signed tokens ----------
export function getExecutiveSecret() {
  if (process.env.EXECUTIVE_AUTH_SECRET && process.env.EXECUTIVE_AUTH_SECRET.length >= 32) {
    return process.env.EXECUTIVE_AUTH_SECRET;
  }
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!serviceKey) return null;
  return crypto.createHmac("sha256", serviceKey).update("ahf-executive-session-v1").digest("hex");
}

export function signToken(payload, ttlSeconds, secret = getExecutiveSecret()) {
  if (!secret) throw new Error("executive secret missing");
  const body = Buffer.from(JSON.stringify({ ...payload, exp: Math.floor(Date.now() / 1000) + ttlSeconds })).toString("base64url");
  const sig = crypto.createHmac("sha256", secret).update(`ahfx.${body}`).digest("base64url");
  return `ahfx.${body}.${sig}`;
}

export function verifyToken(token, expectedType, secret = getExecutiveSecret()) {
  if (!secret || typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 3 || parts[0] !== "ahfx") return null;
  const expected = crypto.createHmac("sha256", secret).update(`ahfx.${parts[1]}`).digest("base64url");
  const a = Buffer.from(parts[2]);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const payload = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
    if (!payload?.exp || payload.exp * 1000 < Date.now()) return null;
    if (expectedType && payload.t !== expectedType) return null;
    return payload;
  } catch {
    return null;
  }
}

// ---------- passwords ----------
const SCRYPT = { N: 16384, r: 8, p: 1, keylen: 64 };

export function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(String(password), salt, SCRYPT.keylen, { N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p, maxmem: 64 * 1024 * 1024 });
  return `scrypt$${SCRYPT.N}$${SCRYPT.r}$${SCRYPT.p}$${salt.toString("base64")}$${hash.toString("base64")}`;
}

export function verifyPassword(password, stored) {
  if (typeof stored !== "string" || !stored.startsWith("scrypt$")) {
    // Spend comparable time so missing accounts are not distinguishable by timing.
    crypto.scryptSync(String(password || ""), "ahf-dummy-salt", SCRYPT.keylen, { N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p, maxmem: 64 * 1024 * 1024 });
    return false;
  }
  const [, n, r, p, saltB64, hashB64] = stored.split("$");
  const expected = Buffer.from(hashB64, "base64");
  const actual = crypto.scryptSync(String(password || ""), Buffer.from(saltB64, "base64"), expected.length, { N: Number(n), r: Number(r), p: Number(p), maxmem: 64 * 1024 * 1024 });
  return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
}

export function passwordProblem(password, mobile) {
  const value = String(password || "");
  if (value.length < 8) return "পাসওয়ার্ড কমপক্ষে ৮ অক্ষরের হতে হবে।";
  if (value.length > 128) return "পাসওয়ার্ড ১২৮ অক্ষরের মধ্যে রাখুন।";
  if (!/[A-Za-z\u0980-\u09FF]/.test(value) || !/[0-9০-৯]/.test(value)) return "পাসওয়ার্ডে অন্তত একটি অক্ষর ও একটি সংখ্যা রাখুন।";
  if (mobile && toAsciiDigits(value).includes(String(mobile).slice(-8))) return "মোবাইল নম্বর দিয়ে পাসওয়ার্ড তৈরি করবেন না।";
  return null;
}

// ---------- activation codes ----------
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function generateActivationCode() {
  const bytes = crypto.randomBytes(8);
  let out = "";
  for (let i = 0; i < 8; i += 1) out += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  return `${out.slice(0, 4)}-${out.slice(4)}`;
}

export function normalizeActivationCode(code) {
  return toAsciiDigits(code).toUpperCase().replace(/[^A-Z0-9]/g, "");
}

export function hashActivationCode(memberId, code, secret = getExecutiveSecret()) {
  return crypto.createHmac("sha256", secret).update(`${memberId}:${normalizeActivationCode(code)}`).digest("hex");
}

export function activationCodeMatches(memberId, code, storedHash, secret = getExecutiveSecret()) {
  if (!storedHash || !code) return false;
  const a = Buffer.from(hashActivationCode(memberId, code, secret));
  const b = Buffer.from(String(storedHash));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// ---------- uploads ----------
export const ATTACHMENT_TYPES = new Map([
  ["image/png", "png"],
  ["image/jpeg", "jpg"],
  ["image/webp", "webp"],
  ["application/pdf", "pdf"],
]);

export function parseDataUrl(dataUrl, allowedTypes = ATTACHMENT_TYPES, maxBytes = 2 * 1024 * 1024) {
  const match = /^data:([a-z/+.-]+);base64,([a-z0-9+/=]+)$/i.exec(String(dataUrl || ""));
  if (!match) return { error: "ফাইলের ফরম্যাট সঠিক নয়।" };
  const type = match[1].toLowerCase();
  if (!allowedTypes.has(type)) return { error: "শুধু PNG, JPEG, WebP ছবি অথবা PDF ফাইল দেওয়া যাবে।" };
  const buffer = Buffer.from(match[2], "base64");
  if (!buffer.length) return { error: "ফাইলটি খালি।" };
  if (buffer.length > maxBytes) return { error: `ফাইলের আকার ${Math.round(maxBytes / 1024)} কিলোবাইটের বেশি হতে পারবে না।` };
  // Verify magic bytes so the declared type matches the content.
  const head = buffer.subarray(0, 12);
  const isPng = head[0] === 0x89 && head[1] === 0x50 && head[2] === 0x4e && head[3] === 0x47;
  const isJpeg = head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
  const isWebp = head.subarray(0, 4).toString("ascii") === "RIFF" && head.subarray(8, 12).toString("ascii") === "WEBP";
  const isPdf = head.subarray(0, 5).toString("ascii") === "%PDF-";
  const ok = (type === "image/png" && isPng) || (type === "image/jpeg" && isJpeg) || (type === "image/webp" && isWebp) || (type === "application/pdf" && isPdf);
  if (!ok) return { error: "ফাইলের ধরন ও ভেতরের তথ্য মিলছে না।" };
  return { type, buffer, ext: allowedTypes.get(type) };
}

export function safeFileName(name) {
  const base = String(name || "file").normalize("NFC").replace(/[^\p{L}\p{M}\p{N}._-]+/gu, "-").replace(/-+/g, "-").slice(0, 60);
  return base || "file";
}

export const MEMBER_PERMISSIONS = ["finance_propose"];

// ---------- usernames & temporary passwords ----------
// Lower-case latin letters, digits, dot, dash, underscore; 3-32 chars; starts with a letter or digit.
export function normalizeUsername(raw) {
  const value = toAsciiDigits(raw).normalize("NFKC").trim().toLowerCase();
  return /^[a-z0-9][a-z0-9._-]{2,31}$/.test(value) ? value : null;
}

const TEMP_UPPER = "ABCDEFGHJKLMNPQRSTUVWXYZ";
const TEMP_LOWER = "abcdefghijkmnpqrstuvwxyz";
const TEMP_DIGIT = "23456789";

function pick(alphabet, count) {
  const bytes = crypto.randomBytes(count);
  let out = "";
  for (let i = 0; i < count; i += 1) out += alphabet[bytes[i] % alphabet.length];
  return out;
}

// Easy to read aloud / type on a phone, no look-alike characters, always passes passwordProblem().
export function generateTempPassword() {
  return `${pick(TEMP_UPPER, 1)}${pick(TEMP_LOWER, 3)}-${pick(TEMP_DIGIT, 4)}-${pick(TEMP_LOWER + TEMP_DIGIT, 4)}`;
}

export function passwordProblemFor(password, { mobile, username } = {}) {
  const base = passwordProblem(password, mobile);
  if (base) return base;
  if (username && String(password).toLowerCase().includes(String(username).toLowerCase())) return "Username দিয়ে পাসওয়ার্ড তৈরি করবেন না।";
  return null;
}
