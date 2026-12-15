// Executive Member Management System - server-side API.
// All executive data is read and written here with the Supabase service role.
// The browser never talks to executive_* tables directly.
import crypto from "crypto";
import { createClient } from "@supabase/supabase-js";
import { dbGetSetting, dbSetSetting } from "./supabase.js";
import {
  MEMBER_PERMISSIONS,
  activationCodeMatches,
  generateActivationCode,
  getExecutiveSecret,
  hashActivationCode,
  hashPassword,
  identityMatches,
  maskMobile,
  normalizeMobile,
  parseDataUrl,
  passwordProblem,
  safeFileName,
  signToken,
  verifyPassword,
  verifyToken,
} from "./executiveCore.js";

const FILE_BUCKET = "executive-files";
const PHOTO_BUCKET = "executive-photos";
const SESSION_TTL = 7 * 24 * 3600;
const STEP_TTL = 15 * 60;
const CODE_TTL_DAYS = 7;
const MAX_FAILED = 5;
const LOCK_MINUTES = 30;

const STATUSES = ["pending_verification", "pending_approval", "approved", "rejected", "suspended"];
const NOTICE_CATEGORIES = ["notice", "announcement", "instruction", "meeting", "internal"];
const PHOTO_TYPES = new Map([["image/png", "png"], ["image/jpeg", "jpg"], ["image/webp", "webp"]]);

const MEMBER_PUBLIC_FIELDS = "id, serial_no, full_name, father_name, area, photo_url, designation";
const MEMBER_ADMIN_FIELDS = "id, serial_no, full_name, father_name, area, mobile, photo_url, designation, show_in_directory, login_enabled, status, permissions, password_hash, password_reset_required, activation_code_hash, activation_code_expires_at, verified_with_code, verification_started_at, submitted_at, failed_attempts, locked_until, session_version, approved_at, approved_by, rejected_at, rejected_by, rejection_reason, suspended_at, suspended_by, last_login_at, extra, created_by, created_at, updated_at";

let dbClient = null;
export function getExecutiveDb() {
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  if (!dbClient) {
    dbClient = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  }
  return dbClient;
}

class ApiError extends Error {
  constructor(status, message, code) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const clean = (value, max = 200) => (typeof value === "string" ? value.normalize("NFC").replace(/\s+/g, " ").trim().slice(0, max) : "");
const cleanMultiline = (value, max = 6000) => (typeof value === "string" ? value.normalize("NFC").replace(/\r\n/g, "\n").trim().slice(0, max) : "");
const isUuid = (value) => typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
const isDate = (value) => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value));
const nowIso = () => new Date().toISOString();

function must(result, message = "ডাটাবেজে কাজটি সম্পন্ন করা যায়নি।") {
  if (result.error) {
    console.error("[Executive DB]", result.error.message || result.error);
    if (result.error.code === "23505") throw new ApiError(409, "এই তথ্য দিয়ে আগে থেকেই একটি রেকর্ড আছে (মোবাইল নম্বর বা ক্রমিক নম্বর একই হতে পারে)।");
    if (result.error.code === "42P01" || /schema cache|does not exist/i.test(result.error.message || "")) {
      throw new ApiError(503, "নির্বাহী সদস্য ব্যবস্থার ডাটাবেজ টেবিল এখনও তৈরি হয়নি। Supabase-এ migration চালান।", "migration_missing");
    }
    throw new ApiError(500, message);
  }
  return result.data;
}

function publicMember(m) {
  if (!m) return null;
  return {
    id: m.id,
    serialNo: m.serial_no,
    fullName: m.full_name,
    fatherName: m.father_name,
    area: m.area,
    photoUrl: m.photo_url || "",
    designation: m.designation || "",
  };
}

function profileMember(m) {
  return {
    ...publicMember(m),
    mobile: m.mobile,
    status: m.status,
    permissions: m.permissions || [],
    approvedAt: m.approved_at,
    lastLoginAt: m.last_login_at,
  };
}

function adminMember(m) {
  const { password_hash: passwordHash, activation_code_hash: codeHash, ...rest } = m;
  delete rest.session_version;
  return {
    ...rest,
    has_password: Boolean(passwordHash),
    activation_code_active: Boolean(codeHash && m.activation_code_expires_at && Date.parse(m.activation_code_expires_at) > Date.now()),
    locked: Boolean(m.locked_until && Date.parse(m.locked_until) > Date.now()),
  };
}

export async function handleExecutiveRequest(ctx) {
  const { action } = ctx;
  if (typeof action !== "string" || !action.startsWith("exec-")) return undefined;

  try {
    const db = getExecutiveDb();
    const secret = getExecutiveSecret();
    if (!db || !secret) {
      throw new ApiError(503, "নির্বাহী সদস্য ব্যবস্থা চালু করতে সার্ভারে SUPABASE_URL ও SUPABASE_SERVICE_ROLE_KEY সেট করা প্রয়োজন।", "service_key_missing");
    }
    const env = { ...ctx, db, secret, ipHash: hashIp(ctx.ip, secret) };

    if (action === "exec-public-members" && ctx.method === "GET") return ctx.send(await publicMembers(env), 200, { "Cache-Control": "no-store" });
    if (action === "exec-verify-mobile" && ctx.method === "POST") return ctx.send(await verifyMobileStep(env, await ctx.parseBody()));
    if (action === "exec-verify-identity" && ctx.method === "POST") return ctx.send(await verifyIdentityStep(env, await ctx.parseBody()));
    if (action === "exec-complete-setup" && ctx.method === "POST") return ctx.send(await completeSetupStep(env, await ctx.parseBody()));
    if (action === "exec-login" && ctx.method === "POST") return ctx.send(await memberLogin(env, await ctx.parseBody()));

    if (action === "exec-me" && ctx.method === "GET") {
      const member = await requireMember(env);
      return ctx.send(await memberDashboard(env, member));
    }
    if (action === "exec-member" && ctx.method === "POST") {
      const member = await requireMember(env);
      return ctx.send(await memberAction(env, member, await ctx.parseBody()));
    }

    if (action === "exec-admin-data" && ctx.method === "GET") {
      const admin = await requireAdmin(env);
      return ctx.send(await adminData(env, admin));
    }
    if (action === "exec-admin" && ctx.method === "POST") {
      const admin = await requireAdmin(env);
      return ctx.send(await adminAction(env, admin, await ctx.parseBody()));
    }

    throw new ApiError(404, "ঠিকানাটি পাওয়া যায়নি।");
  } catch (error) {
    if (error instanceof ApiError) {
      return ctx.send({ error: error.message, code: error.code || undefined }, error.status);
    }
    console.error("[Executive API]", error);
    return ctx.send({ error: "সার্ভারে সাময়িক সমস্যা হয়েছে। কিছুক্ষণ পর আবার চেষ্টা করুন।" }, 500);
  }
}

function hashIp(ip, secret) {
  if (!ip || !secret) return null;
  return crypto.createHmac("sha256", secret).update(`ip:${ip}`).digest("hex").slice(0, 32);
}

async function audit(env, entry) {
  const row = {
    actor_type: entry.actorType,
    actor_id: entry.actorId ? String(entry.actorId) : null,
    actor_label: entry.actorLabel || null,
    action: entry.action,
    target_type: entry.targetType || null,
    target_id: entry.targetId ? String(entry.targetId) : null,
    details: entry.details || {},
    ip_hash: env.ipHash,
  };
  const result = await env.db.from("executive_audit_log").insert(row);
  if (result.error) console.error("[Executive audit]", result.error.message);
}

async function rateLimit(env, key, limit, windowSeconds) {
  const { data, error } = await env.db.rpc("executive_rate_hit", { p_key: key, p_limit: limit, p_window_seconds: windowSeconds });
  if (error) {
    console.error("[Executive rate limit]", error.message);
    throw new ApiError(503, "নিরাপত্তা যাচাই এখন চালানো যাচ্ছে না। কিছুক্ষণ পর চেষ্টা করুন।");
  }
  if (data !== true) throw new ApiError(429, "অনেকবার চেষ্টা করা হয়েছে। নিরাপত্তার জন্য ১৫ মিনিট পর আবার চেষ্টা করুন।");
}

async function getConfig() {
  const stored = await dbGetSetting("executive_config");
  return { requireActivationCode: Boolean(stored?.requireActivationCode) };
}

async function loadMember(env, id) {
  if (!isUuid(id)) return null;
  return must(await env.db.from("executive_members").select(MEMBER_ADMIN_FIELDS).eq("id", id).maybeSingle());
}

async function loadMemberByMobile(env, mobile) {
  return must(await env.db.from("executive_members").select(MEMBER_ADMIN_FIELDS).eq("mobile", mobile).maybeSingle());
}

function assertNotLocked(member) {
  if (member.locked_until && Date.parse(member.locked_until) > Date.now()) {
    throw new ApiError(423, "বারবার ভুল তথ্য দেওয়ায় অ্যাকাউন্টটি সাময়িকভাবে বন্ধ আছে। ৩০ মিনিট পর আবার চেষ্টা করুন অথবা অ্যাডমিনের সঙ্গে যোগাযোগ করুন।");
  }
}

async function registerFailure(env, member, reason) {
  const attempts = (member.failed_attempts || 0) + 1;
  const patch = attempts >= MAX_FAILED
    ? { failed_attempts: 0, locked_until: new Date(Date.now() + LOCK_MINUTES * 60000).toISOString() }
    : { failed_attempts: attempts };
  await env.db.from("executive_members").update(patch).eq("id", member.id);
  await audit(env, { actorType: "public", action: "member.verification_failed", targetType: "member", targetId: member.id, actorLabel: member.full_name, details: { reason, attempts, locked: Boolean(patch.locked_until) } });
  return patch.locked_until ? 0 : MAX_FAILED - attempts;
}

// ===================== PUBLIC =====================
async function publicMembers(env) {
  const rows = must(await env.db.from("executive_members").select(MEMBER_PUBLIC_FIELDS).eq("show_in_directory", true).order("serial_no", { ascending: true }));
  return { members: rows.map(publicMember) };
}

function statusBlockMessage(member) {
  if (!member.login_enabled) return "আপনার লগইন অনুমতি বর্তমানে বন্ধ আছে। অ্যাডমিনের সঙ্গে যোগাযোগ করুন।";
  if (member.status === "approved" && !member.password_reset_required) return "আপনার অ্যাকাউন্ট ইতিমধ্যে সক্রিয়। মোবাইল নম্বর ও পাসওয়ার্ড দিয়ে লগইন করুন।";
  if (member.status === "pending_approval") return "আপনার পরিচয় যাচাই সম্পন্ন হয়েছে এবং আবেদনটি অ্যাডমিনের অনুমোদনের অপেক্ষায় আছে।";
  if (member.status === "rejected") return "আপনার আবেদনটি অনুমোদিত হয়নি। বিস্তারিত জানতে অ্যাডমিনের সঙ্গে যোগাযোগ করুন।";
  if (member.status === "suspended") return "আপনার অ্যাকাউন্টটি স্থগিত আছে। অ্যাডমিনের সঙ্গে যোগাযোগ করুন।";
  return null;
}

async function verifyMobileStep(env, input) {
  await rateLimit(env, `verify-ip:${env.ipHash || "unknown"}`, 15, 900);
  const mobile = normalizeMobile(input?.mobile);
  if (!mobile) throw new ApiError(400, "সঠিক ১১ সংখ্যার মোবাইল নম্বর লিখুন (যেমন ০১৭XXXXXXXX)।");
  await rateLimit(env, `verify-mobile:${mobile}`, 10, 900);
  const member = await loadMemberByMobile(env, mobile);
  if (!member) {
    await audit(env, { actorType: "public", action: "member.mobile_not_found", details: { mobile: maskMobile(mobile) } });
    throw new ApiError(404, "এই মোবাইল নম্বরটি নির্বাহী সদস্যদের তালিকায় পাওয়া যায়নি। নম্বরটি আবার দেখুন অথবা অ্যাডমিনের সঙ্গে যোগাযোগ করুন।");
  }
  assertNotLocked(member);
  const blocked = statusBlockMessage(member);
  if (blocked) throw new ApiError(409, blocked, `status_${member.status}`);

  if (!member.verification_started_at) {
    await env.db.from("executive_members").update({ verification_started_at: nowIso() }).eq("id", member.id);
  }
  const config = await getConfig();
  const codeRequired = config.requireActivationCode || member.password_reset_required;
  await audit(env, { actorType: "public", action: "member.mobile_matched", targetType: "member", targetId: member.id, actorLabel: member.full_name });
  return {
    ok: true,
    verifyToken: signToken({ t: "v1", sub: member.id, sv: member.session_version }, STEP_TTL, env.secret),
    codeRequired,
    maskedMobile: maskMobile(mobile),
  };
}

async function verifyIdentityStep(env, input) {
  const payload = verifyToken(input?.verifyToken, "v1", env.secret);
  if (!payload) throw new ApiError(401, "যাচাইয়ের সময়সীমা শেষ হয়েছে। প্রথম ধাপ থেকে আবার শুরু করুন।", "step_expired");
  await rateLimit(env, `identity-ip:${env.ipHash || "unknown"}`, 20, 900);
  const member = await loadMember(env, payload.sub);
  if (!member || member.session_version !== payload.sv) throw new ApiError(401, "যাচাইয়ের সময়সীমা শেষ হয়েছে। প্রথম ধাপ থেকে আবার শুরু করুন।", "step_expired");
  assertNotLocked(member);
  const blocked = statusBlockMessage(member);
  if (blocked) throw new ApiError(409, blocked, `status_${member.status}`);

  const config = await getConfig();
  const codeRequired = config.requireActivationCode || member.password_reset_required;
  const code = clean(input?.activationCode, 20);

  const identityOk = identityMatches(member.full_name, input?.fullName)
    && identityMatches(member.father_name, input?.fatherName)
    && identityMatches(member.area, input?.area);
  if (!identityOk) {
    const left = await registerFailure(env, member, "identity_mismatch");
    throw new ApiError(401, left > 0
      ? `দেওয়া তথ্য অ্যাডমিন প্যানেলে সংরক্ষিত তথ্যের সঙ্গে মেলেনি। আর ${left.toLocaleString("bn-BD")} বার চেষ্টা করতে পারবেন।`
      : "বারবার ভুল তথ্য দেওয়ায় যাচাই ৩০ মিনিটের জন্য বন্ধ করা হয়েছে।");
  }

  let codeOk = false;
  if (code) {
    const valid = member.activation_code_expires_at && Date.parse(member.activation_code_expires_at) > Date.now()
      && activationCodeMatches(member.id, code, member.activation_code_hash, env.secret);
    if (!valid) {
      const left = await registerFailure(env, member, "activation_code_invalid");
      throw new ApiError(401, left > 0
        ? `অ্যাক্টিভেশন কোডটি সঠিক নয় বা মেয়াদ শেষ। আর ${left.toLocaleString("bn-BD")} বার চেষ্টা করতে পারবেন।`
        : "বারবার ভুল তথ্য দেওয়ায় যাচাই ৩০ মিনিটের জন্য বন্ধ করা হয়েছে।");
    }
    codeOk = true;
  } else if (codeRequired) {
    throw new ApiError(400, "অ্যাডমিনের দেওয়া একবার ব্যবহারযোগ্য অ্যাক্টিভেশন কোডটি লিখুন।", "code_required");
  }

  await env.db.from("executive_members").update({ failed_attempts: 0, locked_until: null }).eq("id", member.id);
  await audit(env, { actorType: "public", action: "member.identity_verified", targetType: "member", targetId: member.id, actorLabel: member.full_name, details: { with_code: codeOk } });
  return {
    ok: true,
    setupToken: signToken({ t: "v2", sub: member.id, sv: member.session_version, c: codeOk ? 1 : 0 }, STEP_TTL, env.secret),
    withCode: codeOk,
  };
}

async function completeSetupStep(env, input) {
  const payload = verifyToken(input?.setupToken, "v2", env.secret);
  if (!payload) throw new ApiError(401, "যাচাইয়ের সময়সীমা শেষ হয়েছে। প্রথম ধাপ থেকে আবার শুরু করুন।", "step_expired");
  const member = await loadMember(env, payload.sub);
  if (!member || member.session_version !== payload.sv) throw new ApiError(401, "যাচাইয়ের সময়সীমা শেষ হয়েছে। প্রথম ধাপ থেকে আবার শুরু করুন।", "step_expired");
  const blocked = statusBlockMessage(member);
  if (blocked) throw new ApiError(409, blocked, `status_${member.status}`);

  const password = String(input?.password || "");
  if (password !== String(input?.confirmPassword || "")) throw new ApiError(400, "দুটি পাসওয়ার্ড মেলেনি।");
  const problem = passwordProblem(password, member.mobile);
  if (problem) throw new ApiError(400, problem);

  const withCode = payload.c === 1;
  const restoreApproval = member.password_reset_required && withCode && Boolean(member.approved_at);
  const patch = {
    password_hash: hashPassword(password),
    status: restoreApproval ? "approved" : "pending_approval",
    password_reset_required: false,
    verified_with_code: withCode,
    submitted_at: nowIso(),
    session_version: member.session_version + 1,
    failed_attempts: 0,
    locked_until: null,
    ...(withCode ? { activation_code_hash: null, activation_code_expires_at: null } : {}),
  };
  const updated = must(await env.db.from("executive_members").update(patch).eq("id", member.id).eq("session_version", member.session_version).select("id"));
  if (!updated?.length) throw new ApiError(409, "এই আবেদন ইতিমধ্যে জমা হয়েছে। প্রথম ধাপ থেকে আবার শুরু করুন।");
  await audit(env, { actorType: "member", actorId: member.id, actorLabel: member.full_name, action: restoreApproval ? "member.password_reset_completed" : "member.setup_submitted", targetType: "member", targetId: member.id, details: { with_code: withCode } });
  return {
    ok: true,
    accountStatus: patch.status,
    message: restoreApproval
      ? "নতুন পাসওয়ার্ড সংরক্ষিত হয়েছে। এখন মোবাইল নম্বর ও নতুন পাসওয়ার্ড দিয়ে লগইন করুন।"
      : "পরিচয় যাচাই ও পাসওয়ার্ড তৈরি সম্পন্ন হয়েছে। আপনার আবেদন এখন অ্যাডমিনের অনুমোদনের অপেক্ষায় (Pending Approval)।",
  };
}

async function memberLogin(env, input) {
  await rateLimit(env, `login-ip:${env.ipHash || "unknown"}`, 20, 900);
  const mobile = normalizeMobile(input?.mobile);
  const password = String(input?.password || "");
  if (!mobile || !password) throw new ApiError(400, "মোবাইল নম্বর ও পাসওয়ার্ড লিখুন।");
  await rateLimit(env, `login-mobile:${mobile}`, 10, 900);
  const member = await loadMemberByMobile(env, mobile);
  const generic = "মোবাইল নম্বর অথবা পাসওয়ার্ড সঠিক নয়। প্রথমবার হলে আগে পরিচয় যাচাই করে পাসওয়ার্ড তৈরি করুন।";
  if (!member) {
    verifyPassword(password, null);
    throw new ApiError(401, generic);
  }
  assertNotLocked(member);
  if (!verifyPassword(password, member.password_hash)) {
    if (member.password_hash) await registerFailure(env, member, "wrong_password");
    throw new ApiError(401, generic);
  }
  if (!member.login_enabled) throw new ApiError(403, "আপনার লগইন অনুমতি বর্তমানে বন্ধ আছে। অ্যাডমিনের সঙ্গে যোগাযোগ করুন।", "login_disabled");
  if (member.status === "pending_approval") throw new ApiError(403, "আপনার আবেদন এখনও অ্যাডমিনের অনুমোদনের অপেক্ষায় আছে। অনুমোদনের পর লগইন করতে পারবেন।", "pending_approval");
  if (member.status === "rejected") throw new ApiError(403, "আপনার আবেদন অনুমোদিত হয়নি। অ্যাডমিনের সঙ্গে যোগাযোগ করুন।", "rejected");
  if (member.status === "suspended") throw new ApiError(403, "আপনার অ্যাকাউন্টটি স্থগিত আছে। অ্যাডমিনের সঙ্গে যোগাযোগ করুন।", "suspended");
  if (member.status !== "approved") throw new ApiError(403, "আগে পরিচয় যাচাই সম্পন্ন করুন।", member.status);

  await env.db.from("executive_members").update({ last_login_at: nowIso(), failed_attempts: 0, locked_until: null }).eq("id", member.id);
  await audit(env, { actorType: "member", actorId: member.id, actorLabel: member.full_name, action: "member.login", targetType: "member", targetId: member.id });
  return {
    ok: true,
    token: signToken({ t: "s", sub: member.id, sv: member.session_version }, SESSION_TTL, env.secret),
    member: profileMember(member),
  };
}

// ===================== MEMBER =====================
async function requireMember(env) {
  const header = env.getHeader("authorization") || "";
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  const payload = verifyToken(token, "s", env.secret);
  if (!payload) throw new ApiError(401, "সেশনের মেয়াদ শেষ হয়েছে। আবার লগইন করুন।", "session_expired");
  const member = await loadMember(env, payload.sub);
  if (!member || member.session_version !== payload.sv) throw new ApiError(401, "সেশনের মেয়াদ শেষ হয়েছে। আবার লগইন করুন।", "session_expired");
  if (!member.login_enabled || member.status !== "approved") {
    throw new ApiError(403, statusBlockMessage(member) || "আপনার অ্যাকাউন্ট এখন সক্রিয় নেই।", "inactive");
  }
  return member;
}

async function signAttachmentUrls(env, rows, field = "attachments") {
  const paths = [];
  for (const row of rows) for (const file of row[field] || []) if (file?.path) paths.push(file.path);
  if (!paths.length) return rows;
  const { data, error } = await env.db.storage.from(FILE_BUCKET).createSignedUrls([...new Set(paths)], 3600);
  if (error) {
    console.error("[Executive storage sign]", error.message);
    return rows;
  }
  const map = new Map((data || []).map((item) => [item.path, item.signedUrl]));
  return rows.map((row) => ({ ...row, [field]: (row[field] || []).map((file) => ({ ...file, url: map.get(file.path) || null })) }));
}

async function uploadAttachments(env, ownerId, kind, files) {
  if (files == null) return [];
  if (!Array.isArray(files)) throw new ApiError(400, "সংযুক্ত ফাইলের তালিকা সঠিক নয়।");
  if (files.length > 3) throw new ApiError(400, "একবারে সর্বোচ্চ ৩টি ফাইল সংযুক্ত করা যাবে।");
  const parsed = files.map((file) => {
    const result = parseDataUrl(file?.dataUrl);
    if (result.error) throw new ApiError(400, `${clean(file?.name, 60) || "ফাইল"}: ${result.error}`);
    return { ...result, name: safeFileName(file?.name) };
  });
  const total = parsed.reduce((sum, item) => sum + item.buffer.length, 0);
  if (total > 3 * 1024 * 1024) throw new ApiError(400, "সব ফাইল মিলিয়ে ৩ মেগাবাইটের বেশি হতে পারবে না।");
  const saved = [];
  for (const item of parsed) {
    const path = `${ownerId}/${kind}/${crypto.randomUUID()}.${item.ext}`;
    const { error } = await env.db.storage.from(FILE_BUCKET).upload(path, item.buffer, { contentType: item.type, upsert: false });
    if (error) {
      console.error("[Executive storage upload]", error.message);
      throw new ApiError(502, "ফাইল আপলোড করা যায়নি। কিছুক্ষণ পর আবার চেষ্টা করুন।");
    }
    saved.push({ path, name: item.name, type: item.type, size: item.buffer.length });
  }
  return saved;
}

async function memberDashboard(env, member) {
  const [notices, adviceRequests, myResponses, assignments, reports, messages, financial] = await Promise.all([
    env.db.from("executive_notices").select("*").eq("published", true).order("pinned", { ascending: false }).order("created_at", { ascending: false }).limit(100),
    env.db.from("executive_advice_requests").select("*").order("created_at", { ascending: false }).limit(50),
    env.db.from("executive_advice_responses").select("*").eq("member_id", member.id).order("created_at", { ascending: false }),
    env.db.from("executive_task_assignments").select("*, task:executive_tasks(*)").eq("member_id", member.id).order("updated_at", { ascending: false }),
    env.db.from("executive_reports").select("*").eq("member_id", member.id).order("created_at", { ascending: false }),
    env.db.from("executive_messages").select("*").eq("member_id", member.id).order("created_at", { ascending: true }).limit(500),
    member.permissions?.includes("finance_propose")
      ? env.db.from("executive_financial_requests").select("*").eq("requested_by_type", "member").eq("requested_by", member.id).order("created_at", { ascending: false })
      : Promise.resolve({ data: [] }),
  ]);
  const assignmentRows = must(assignments);
  const updates = assignmentRows.length
    ? must(await env.db.from("executive_task_updates").select("*").in("assignment_id", assignmentRows.map((a) => a.id)).order("created_at", { ascending: true }))
    : [];
  const signedUpdates = await signAttachmentUrls(env, updates);
  return {
    member: profileMember(member),
    notices: must(notices),
    adviceRequests: must(adviceRequests),
    myResponses: must(myResponses),
    tasks: assignmentRows.map((a) => ({ ...a, updates: signedUpdates.filter((u) => u.assignment_id === a.id) })),
    reports: await signAttachmentUrls(env, must(reports)),
    messages: must(messages),
    financialRequests: must(financial),
  };
}

async function memberAction(env, member, input) {
  const op = input?.op;
  const actor = { actorType: "member", actorId: member.id, actorLabel: member.full_name };

  if (op === "submit-advice") {
    const kind = ["advice", "opinion", "proposal"].includes(input.kind) ? input.kind : "advice";
    const body = cleanMultiline(input.body, 6000);
    if (!body) throw new ApiError(400, "আপনার পরামর্শ বা মতামত লিখুন।");
    let requestId = null;
    if (input.requestId) {
      if (!isUuid(input.requestId)) throw new ApiError(404, "পরামর্শের বিষয়টি পাওয়া যায়নি।");
      const request = must(await env.db.from("executive_advice_requests").select("id, status").eq("id", input.requestId).maybeSingle());
      if (!request) throw new ApiError(404, "পরামর্শের বিষয়টি পাওয়া যায়নি।");
      if (request.status !== "open") throw new ApiError(409, "এই বিষয়ে পরামর্শ গ্রহণ বন্ধ হয়ে গেছে।");
      requestId = request.id;
    }
    const row = must(await env.db.from("executive_advice_responses").insert({
      request_id: requestId, member_id: member.id, member_name: member.full_name, kind, title: clean(input.title, 200) || null, body,
    }).select().single());
    await audit(env, { ...actor, action: `advice.${kind}_submitted`, targetType: "advice_response", targetId: row.id, details: { request_id: requestId } });
    return { ok: true, message: "আপনার মতামত অ্যাডমিনের কাছে পাঠানো হয়েছে।" };
  }

  if (op === "task-accept" || op === "task-update") {
    if (!isUuid(input.assignmentId)) throw new ApiError(404, "কাজটি পাওয়া যায়নি।");
    const assignment = must(await env.db.from("executive_task_assignments").select("*").eq("id", input.assignmentId).eq("member_id", member.id).maybeSingle());
    if (!assignment) throw new ApiError(404, "কাজটি পাওয়া যায়নি।");
    if (assignment.status === "completed") throw new ApiError(409, "এই কাজটি ইতিমধ্যে সম্পন্ন হিসেবে অনুমোদিত হয়েছে।");
    if (op === "task-accept") {
      if (assignment.status !== "assigned") throw new ApiError(409, "কাজটি আগেই গ্রহণ করা হয়েছে।");
      must(await env.db.from("executive_task_assignments").update({ status: "accepted", accepted_at: nowIso() }).eq("id", assignment.id));
      await env.db.from("executive_task_updates").insert({ assignment_id: assignment.id, author_type: "member", author_label: member.full_name, note: "কাজটি গ্রহণ করা হয়েছে।" });
      await audit(env, { ...actor, action: "task.accepted", targetType: "task_assignment", targetId: assignment.id });
      return { ok: true, message: "কাজটি গ্রহণ করা হয়েছে।" };
    }
    if (assignment.status === "assigned") throw new ApiError(409, "অগ্রগতি জানানোর আগে কাজটি গ্রহণ করুন।");
    const complete = Boolean(input.complete);
    const progress = complete ? 100 : Math.max(0, Math.min(100, Math.round(Number(input.progress))));
    if (!Number.isFinite(progress)) throw new ApiError(400, "অগ্রগতির হার (০–১০০) দিন।");
    const note = cleanMultiline(input.note, 6000);
    if (complete && !note) throw new ApiError(400, "কাজ সম্পন্নের রিপোর্ট লিখুন।");
    if (!note && !input.attachments?.length) throw new ApiError(400, "অগ্রগতির বিবরণ লিখুন।");
    const attachments = await uploadAttachments(env, member.id, "tasks", input.attachments);
    must(await env.db.from("executive_task_updates").insert({ assignment_id: assignment.id, author_type: "member", author_label: member.full_name, progress: complete ? 100 : progress, note, attachments }));
    must(await env.db.from("executive_task_assignments").update(complete
      ? { status: "submitted", progress: 100, completion_report: note, submitted_at: nowIso() }
      : { status: "in_progress", progress }).eq("id", assignment.id));
    await audit(env, { ...actor, action: complete ? "task.completion_submitted" : "task.progress_updated", targetType: "task_assignment", targetId: assignment.id, details: { progress: complete ? 100 : progress, files: attachments.length } });
    return { ok: true, message: complete ? "কাজ সম্পন্নের রিপোর্ট অ্যাডমিনের কাছে পাঠানো হয়েছে।" : "অগ্রগতি সংরক্ষণ করা হয়েছে।" };
  }

  if (op === "submit-report") {
    const title = clean(input.title, 200);
    const body = cleanMultiline(input.body, 10000);
    if (title.length < 2 || !body) throw new ApiError(400, "রিপোর্টের শিরোনাম ও বিবরণ লিখুন।");
    const activityDate = isDate(input.activityDate) ? input.activityDate : null;
    const attachments = await uploadAttachments(env, member.id, "reports", input.attachments);
    const row = must(await env.db.from("executive_reports").insert({ member_id: member.id, member_name: member.full_name, title, body, activity_date: activityDate, attachments }).select("id").single());
    await audit(env, { ...actor, action: "report.submitted", targetType: "report", targetId: row.id, details: { title, files: attachments.length } });
    return { ok: true, message: "রিপোর্ট জমা হয়েছে।" };
  }

  if (op === "send-message") {
    const body = cleanMultiline(input.body, 4000);
    if (!body) throw new ApiError(400, "বার্তা লিখুন।");
    const taskId = isUuid(input.taskId) ? input.taskId : null;
    if (taskId) {
      const owns = must(await env.db.from("executive_task_assignments").select("id").eq("task_id", taskId).eq("member_id", member.id).maybeSingle());
      if (!owns) throw new ApiError(404, "কাজটি পাওয়া যায়নি।");
    }
    must(await env.db.from("executive_messages").insert({ member_id: member.id, sender_type: "member", sender_label: member.full_name, subject: clean(input.subject, 200) || null, body, important: Boolean(input.important), task_id: taskId }));
    await audit(env, { ...actor, action: "message.sent_to_admin", targetType: "member", targetId: member.id });
    return { ok: true, message: "বার্তা পাঠানো হয়েছে।" };
  }

  if (op === "mark-read") {
    must(await env.db.from("executive_messages").update({ read_at: nowIso() }).eq("member_id", member.id).eq("sender_type", "admin").is("read_at", null));
    return { ok: true };
  }

  if (op === "change-password") {
    if (!verifyPassword(input.currentPassword, member.password_hash)) throw new ApiError(400, "বর্তমান পাসওয়ার্ড সঠিক নয়।");
    if (String(input.newPassword || "") !== String(input.confirmPassword || "")) throw new ApiError(400, "নতুন পাসওয়ার্ড দুটি মেলেনি।");
    const problem = passwordProblem(input.newPassword, member.mobile);
    if (problem) throw new ApiError(400, problem);
    const sv = member.session_version + 1;
    must(await env.db.from("executive_members").update({ password_hash: hashPassword(input.newPassword), session_version: sv }).eq("id", member.id));
    await audit(env, { ...actor, action: "member.password_changed", targetType: "member", targetId: member.id });
    return { ok: true, message: "পাসওয়ার্ড পরিবর্তন হয়েছে।", token: signToken({ t: "s", sub: member.id, sv }, SESSION_TTL, env.secret) };
  }

  if (op === "finance-propose") {
    if (!member.permissions?.includes("finance_propose")) throw new ApiError(403, "আর্থিক প্রস্তাব জমা দেওয়ার অনুমতি আপনার নেই।");
    const title = clean(input.title, 200);
    const amount = Number(input.amount);
    if (title.length < 2 || !Number.isFinite(amount) || amount <= 0 || amount > 100000000) throw new ApiError(400, "প্রস্তাবের শিরোনাম ও সঠিক টাকার পরিমাণ দিন।");
    const row = must(await env.db.from("executive_financial_requests").insert({
      title, purpose: cleanMultiline(input.purpose, 4000), amount, requested_by_type: "member", requested_by: member.id, requested_by_label: member.full_name, required_approvals: 2,
    }).select("id").single());
    await audit(env, { ...actor, action: "finance.request_created", targetType: "financial_request", targetId: row.id, details: { amount, title } });
    return { ok: true, message: "আর্থিক প্রস্তাব জমা হয়েছে। অন্তত দুইজন অ্যাডমিনের অনুমোদন ছাড়া এটি কার্যকর হবে না।" };
  }

  throw new ApiError(400, "কাজটি শনাক্ত করা যায়নি।");
}

// ===================== ADMIN =====================
async function requireAdmin(env) {
  const auth = await env.verifyAdmin();
  if (!auth?.ok) throw new ApiError(401, auth?.error || "অ্যাডমিন অনুমতি নেই।");
  return { email: auth.email };
}

async function adminData(env) {
  const [members, notices, adviceRequests, adviceResponses, tasks, assignments, updates, reports, messages, finRequests, finApprovals, auditLog, config] = await Promise.all([
    env.db.from("executive_members").select(MEMBER_ADMIN_FIELDS).order("serial_no", { ascending: true }),
    env.db.from("executive_notices").select("*").order("created_at", { ascending: false }).limit(200),
    env.db.from("executive_advice_requests").select("*").order("created_at", { ascending: false }).limit(200),
    env.db.from("executive_advice_responses").select("*").order("created_at", { ascending: false }).limit(500),
    env.db.from("executive_tasks").select("*").order("created_at", { ascending: false }).limit(200),
    env.db.from("executive_task_assignments").select("*").order("updated_at", { ascending: false }).limit(1000),
    env.db.from("executive_task_updates").select("*").order("created_at", { ascending: true }).limit(2000),
    env.db.from("executive_reports").select("*").order("created_at", { ascending: false }).limit(300),
    env.db.from("executive_messages").select("*").order("created_at", { ascending: true }).limit(2000),
    env.db.from("executive_financial_requests").select("*").order("created_at", { ascending: false }).limit(200),
    env.db.from("executive_financial_approvals").select("*").order("created_at", { ascending: true }),
    env.db.from("executive_audit_log").select("*").order("created_at", { ascending: false }).limit(300),
    getConfig(),
  ]);
  return {
    members: must(members).map(adminMember),
    notices: must(notices),
    adviceRequests: must(adviceRequests),
    adviceResponses: must(adviceResponses),
    tasks: must(tasks),
    assignments: must(assignments),
    taskUpdates: await signAttachmentUrls(env, must(updates)),
    reports: await signAttachmentUrls(env, must(reports)),
    messages: must(messages),
    financialRequests: must(finRequests),
    financialApprovals: must(finApprovals),
    auditLog: must(auditLog),
    config,
    permissionsCatalog: MEMBER_PERMISSIONS,
  };
}

async function savePhoto(env, memberId, photo) {
  if (photo === undefined) return undefined;
  if (photo === null || photo === "") return null;
  if (typeof photo !== "string") throw new ApiError(400, "ছবির তথ্য সঠিক নয়।");
  if (/^https:\/\//i.test(photo)) return photo.slice(0, 1000);
  const parsed = parseDataUrl(photo, PHOTO_TYPES, 1024 * 1024);
  if (parsed.error) throw new ApiError(400, `ছবি: ${parsed.error}`);
  const path = `${memberId}/${crypto.randomUUID()}.${parsed.ext}`;
  const { error } = await env.db.storage.from(PHOTO_BUCKET).upload(path, parsed.buffer, { contentType: parsed.type, upsert: false });
  if (error) {
    console.error("[Executive photo upload]", error.message);
    throw new ApiError(502, "ছবি আপলোড করা যায়নি।");
  }
  return env.db.storage.from(PHOTO_BUCKET).getPublicUrl(path).data.publicUrl;
}

function memberFields(input, { partial }) {
  const out = {};
  const errors = [];
  const set = (key, value) => { out[key] = value; };
  if (!partial || input.serialNo !== undefined) {
    const serial = Number(String(input.serialNo ?? "").replace(/[০-৯]/g, (d) => "০১২৩৪৫৬৭৮৯".indexOf(d)));
    if (!Number.isInteger(serial) || serial < 1 || serial > 100000) errors.push("সঠিক ক্রমিক নম্বর দিন।");
    else set("serial_no", serial);
  }
  for (const [key, column, label] of [["fullName", "full_name", "সদস্যের নাম"], ["fatherName", "father_name", "পিতার নাম"], ["area", "area", "এলাকার নাম"]]) {
    if (!partial || input[key] !== undefined) {
      const value = clean(input[key], 120);
      if (value.length < 2) errors.push(`${label} লিখুন।`);
      else set(column, value);
    }
  }
  if (!partial || input.mobile !== undefined) {
    const mobile = normalizeMobile(input.mobile);
    if (!mobile) errors.push("সঠিক ১১ সংখ্যার মোবাইল নম্বর দিন।");
    else set("mobile", mobile);
  }
  if (input.designation !== undefined) set("designation", clean(input.designation, 120) || null);
  if (input.showInDirectory !== undefined) set("show_in_directory", Boolean(input.showInDirectory));
  if (input.loginEnabled !== undefined) set("login_enabled", Boolean(input.loginEnabled));
  if (errors.length) throw new ApiError(400, errors.join(" "));
  return out;
}

async function adminAction(env, admin, input) {
  const op = input?.op;
  const actor = { actorType: "admin", actorId: admin.email, actorLabel: admin.email };
  const memberOrFail = async () => {
    const member = await loadMember(env, input.id);
    if (!member) throw new ApiError(404, "সদস্য পাওয়া যায়নি।");
    return member;
  };

  // ---------- members ----------
  if (op === "member-create") {
    const fields = memberFields(input, { partial: false });
    const id = crypto.randomUUID();
    const photo = await savePhoto(env, id, input.photo);
    const row = must(await env.db.from("executive_members").insert({ id, ...fields, photo_url: photo ?? null, created_by: admin.email }).select(MEMBER_ADMIN_FIELDS).single());
    await audit(env, { ...actor, action: "member.created", targetType: "member", targetId: id, details: { serial_no: row.serial_no, name: row.full_name } });
    return { ok: true, member: adminMember(row), message: "নির্বাহী সদস্য যুক্ত হয়েছে।" };
  }

  if (op === "member-update") {
    const member = await memberOrFail();
    const fields = memberFields(input, { partial: true });
    const photo = await savePhoto(env, member.id, input.photo);
    if (photo !== undefined) fields.photo_url = photo;
    // Changing the mobile number or login permission invalidates existing sessions.
    if ((fields.mobile && fields.mobile !== member.mobile) || (fields.login_enabled === false && member.login_enabled)) {
      fields.session_version = member.session_version + 1;
    }
    const row = must(await env.db.from("executive_members").update(fields).eq("id", member.id).select(MEMBER_ADMIN_FIELDS).single());
    const changed = Object.keys(fields).filter((key) => key !== "session_version" && JSON.stringify(fields[key]) !== JSON.stringify(member[key]));
    await audit(env, { ...actor, action: "member.updated", targetType: "member", targetId: member.id, details: { changed } });
    return { ok: true, member: adminMember(row), message: "সদস্যের তথ্য হালনাগাদ হয়েছে।" };
  }

  if (op === "member-delete") {
    const member = await memberOrFail();
    must(await env.db.from("executive_members").delete().eq("id", member.id));
    await audit(env, { ...actor, action: "member.deleted", targetType: "member", targetId: member.id, details: { serial_no: member.serial_no, name: member.full_name, father_name: member.father_name, area: member.area, status: member.status } });
    return { ok: true, message: "সদস্য মুছে ফেলা হয়েছে।" };
  }

  if (op === "member-set-login") {
    const member = await memberOrFail();
    const enabled = Boolean(input.enabled);
    const patch = { login_enabled: enabled, ...(enabled ? {} : { session_version: member.session_version + 1 }) };
    must(await env.db.from("executive_members").update(patch).eq("id", member.id));
    await audit(env, { ...actor, action: enabled ? "member.login_enabled" : "member.login_disabled", targetType: "member", targetId: member.id });
    return { ok: true, message: enabled ? "লগইন অনুমতি চালু হয়েছে।" : "লগইন অনুমতি বন্ধ হয়েছে।" };
  }

  if (op === "member-approve") {
    const member = await memberOrFail();
    if (member.status !== "pending_approval") throw new ApiError(409, "শুধু অনুমোদনের অপেক্ষায় থাকা আবেদন অনুমোদন করা যায়।");
    if (!member.password_hash) throw new ApiError(409, "সদস্য এখনও পাসওয়ার্ড তৈরি করেননি।");
    must(await env.db.from("executive_members").update({ status: "approved", approved_at: nowIso(), approved_by: admin.email, rejection_reason: null }).eq("id", member.id));
    await audit(env, { ...actor, action: "member.approved", targetType: "member", targetId: member.id, details: { verified_with_code: member.verified_with_code } });
    return { ok: true, message: "সদস্যের অ্যাকাউন্ট অনুমোদিত ও সক্রিয় হয়েছে।" };
  }

  if (op === "member-reject") {
    const member = await memberOrFail();
    if (!["pending_approval", "pending_verification"].includes(member.status)) throw new ApiError(409, "এই অবস্থায় আবেদন বাতিল করা যায় না।");
    const reason = clean(input.reason, 500);
    must(await env.db.from("executive_members").update({ status: "rejected", rejected_at: nowIso(), rejected_by: admin.email, rejection_reason: reason || null, session_version: member.session_version + 1 }).eq("id", member.id));
    await audit(env, { ...actor, action: "member.rejected", targetType: "member", targetId: member.id, details: { reason } });
    return { ok: true, message: "আবেদন বাতিল করা হয়েছে।" };
  }

  if (op === "member-suspend") {
    const member = await memberOrFail();
    if (member.status === "suspended") throw new ApiError(409, "অ্যাকাউন্টটি আগেই স্থগিত।");
    const reason = clean(input.reason, 500);
    must(await env.db.from("executive_members").update({
      status: "suspended", suspended_at: nowIso(), suspended_by: admin.email, session_version: member.session_version + 1,
      extra: { ...(member.extra || {}), status_before_suspension: member.status, suspension_reason: reason || null },
    }).eq("id", member.id));
    await audit(env, { ...actor, action: "member.suspended", targetType: "member", targetId: member.id, details: { reason, previous_status: member.status } });
    return { ok: true, message: "অ্যাকাউন্ট স্থগিত করা হয়েছে।" };
  }

  if (op === "member-reinstate") {
    const member = await memberOrFail();
    if (member.status !== "suspended") throw new ApiError(409, "শুধু স্থগিত অ্যাকাউন্ট পুনরায় চালু করা যায়।");
    const previous = member.extra?.status_before_suspension;
    const status = previous && previous !== "suspended" && STATUSES.includes(previous) ? previous : (member.password_hash && member.approved_at ? "approved" : "pending_verification");
    const extra = { ...(member.extra || {}) };
    delete extra.status_before_suspension;
    must(await env.db.from("executive_members").update({ status, suspended_at: null, suspended_by: null, extra }).eq("id", member.id));
    await audit(env, { ...actor, action: "member.reinstated", targetType: "member", targetId: member.id, details: { status } });
    return { ok: true, message: "অ্যাকাউন্ট পুনরায় চালু হয়েছে।" };
  }

  if (op === "member-reopen") {
    const member = await memberOrFail();
    if (member.status !== "rejected") throw new ApiError(409, "শুধু বাতিল আবেদন পুনরায় খোলা যায়।");
    must(await env.db.from("executive_members").update({ status: "pending_verification", password_hash: null, verified_with_code: false, submitted_at: null, session_version: member.session_version + 1 }).eq("id", member.id));
    await audit(env, { ...actor, action: "member.reopened", targetType: "member", targetId: member.id });
    return { ok: true, message: "সদস্য আবার পরিচয় যাচাই করে আবেদন করতে পারবেন।" };
  }

  if (op === "member-issue-code" || op === "member-reset-password") {
    const member = await memberOrFail();
    if (member.status === "suspended") throw new ApiError(409, "স্থগিত অ্যাকাউন্টের জন্য কোড দেওয়া যাবে না। আগে অ্যাকাউন্ট চালু করুন।");
    if (member.status === "rejected") throw new ApiError(409, "বাতিল আবেদন আগে পুনরায় খুলুন।");
    const code = generateActivationCode();
    const expiresAt = new Date(Date.now() + CODE_TTL_DAYS * 86400000).toISOString();
    const patch = { activation_code_hash: hashActivationCode(member.id, code, env.secret), activation_code_expires_at: expiresAt, failed_attempts: 0, locked_until: null };
    if (op === "member-reset-password") {
      if (!member.password_hash) throw new ApiError(409, "সদস্য এখনও পাসওয়ার্ড তৈরি করেননি; শুধু অ্যাক্টিভেশন কোড দিন।");
      Object.assign(patch, {
        password_hash: null,
        status: "pending_verification",
        password_reset_required: member.status === "approved",
        session_version: member.session_version + 1,
      });
    } else if (member.status === "approved" || member.status === "pending_approval") {
      throw new ApiError(409, "এই সদস্যের পরিচয় যাচাই আগেই সম্পন্ন। পাসওয়ার্ড ভুলে গেলে পাসওয়ার্ড রিসেট ব্যবহার করুন।");
    }
    must(await env.db.from("executive_members").update(patch).eq("id", member.id));
    await audit(env, { ...actor, action: op === "member-reset-password" ? "member.password_reset" : "member.activation_code_issued", targetType: "member", targetId: member.id, details: { expires_at: expiresAt } });
    return {
      ok: true,
      code,
      expiresAt,
      message: op === "member-reset-password"
        ? "পাসওয়ার্ড রিসেট হয়েছে। সদস্যকে কোডটি সরাসরি দিন; তিনি আবার পরিচয় যাচাই করে নতুন পাসওয়ার্ড তৈরি করবেন।"
        : "অ্যাক্টিভেশন কোড তৈরি হয়েছে। কোডটি শুধু এখনই দেখা যাবে, সদস্যকে সরাসরি দিন।",
    };
  }

  if (op === "member-unlock") {
    const member = await memberOrFail();
    must(await env.db.from("executive_members").update({ failed_attempts: 0, locked_until: null }).eq("id", member.id));
    await audit(env, { ...actor, action: "member.unlocked", targetType: "member", targetId: member.id });
    return { ok: true, message: "অ্যাকাউন্টের সাময়িক লক খুলে দেওয়া হয়েছে।" };
  }

  if (op === "member-set-permissions") {
    const member = await memberOrFail();
    const permissions = Array.isArray(input.permissions) ? [...new Set(input.permissions.filter((p) => MEMBER_PERMISSIONS.includes(p)))] : [];
    must(await env.db.from("executive_members").update({ permissions }).eq("id", member.id));
    await audit(env, { ...actor, action: "member.permissions_changed", targetType: "member", targetId: member.id, details: { before: member.permissions, after: permissions } });
    return { ok: true, message: "সদস্যের অনুমতি হালনাগাদ হয়েছে।" };
  }

  // ---------- notices ----------
  if (op === "notice-save") {
    const title = clean(input.title, 200);
    const body = cleanMultiline(input.body, 8000);
    if (title.length < 2 || !body) throw new ApiError(400, "নোটিশের শিরোনাম ও বিবরণ লিখুন।");
    const category = NOTICE_CATEGORIES.includes(input.category) ? input.category : "notice";
    const meetingAt = input.meetingAt && !Number.isNaN(Date.parse(input.meetingAt)) ? new Date(input.meetingAt).toISOString() : null;
    const row = { title, body, category, meeting_at: category === "meeting" ? meetingAt : null, meeting_place: category === "meeting" ? clean(input.meetingPlace, 200) || null : null, pinned: Boolean(input.pinned), published: input.published !== false };
    let id = input.id;
    if (id) {
      if (!isUuid(id)) throw new ApiError(400, "নোটিশ শনাক্ত করা যায়নি।");
      must(await env.db.from("executive_notices").update(row).eq("id", id));
    } else {
      id = must(await env.db.from("executive_notices").insert({ ...row, created_by: admin.email }).select("id").single()).id;
    }
    await audit(env, { ...actor, action: input.id ? "notice.updated" : "notice.created", targetType: "notice", targetId: id, details: { title, category } });
    return { ok: true, message: "নোটিশ সংরক্ষণ হয়েছে।" };
  }

  if (op === "notice-delete") {
    if (!isUuid(input.id)) throw new ApiError(400, "নোটিশ শনাক্ত করা যায়নি।");
    const row = must(await env.db.from("executive_notices").delete().eq("id", input.id).select("title"));
    await audit(env, { ...actor, action: "notice.deleted", targetType: "notice", targetId: input.id, details: { title: row?.[0]?.title } });
    return { ok: true, message: "নোটিশ মুছে ফেলা হয়েছে।" };
  }

  // ---------- advice ----------
  if (op === "advice-create") {
    const title = clean(input.title, 200);
    const description = cleanMultiline(input.description, 6000);
    if (title.length < 2 || !description) throw new ApiError(400, "বিষয় ও বিবরণ লিখুন।");
    const row = must(await env.db.from("executive_advice_requests").insert({ title, description, deadline: isDate(input.deadline) ? input.deadline : null, created_by: admin.email }).select("id").single());
    await audit(env, { ...actor, action: "advice.request_created", targetType: "advice_request", targetId: row.id, details: { title } });
    return { ok: true, message: "পরামর্শ চাওয়ার বিষয়টি সদস্যদের ড্যাশবোর্ডে প্রকাশিত হয়েছে।" };
  }

  if (op === "advice-status") {
    if (!isUuid(input.id) || !["open", "closed"].includes(input.status)) throw new ApiError(400, "তথ্য সঠিক নয়।");
    must(await env.db.from("executive_advice_requests").update({ status: input.status }).eq("id", input.id));
    await audit(env, { ...actor, action: `advice.request_${input.status}`, targetType: "advice_request", targetId: input.id });
    return { ok: true, message: input.status === "closed" ? "পরামর্শ গ্রহণ বন্ধ করা হয়েছে।" : "পরামর্শ গ্রহণ আবার চালু হয়েছে।" };
  }

  if (op === "advice-review") {
    const statuses = ["under_review", "accepted", "declined", "implemented"];
    if (!isUuid(input.id) || !statuses.includes(input.status)) throw new ApiError(400, "তথ্য সঠিক নয়।");
    must(await env.db.from("executive_advice_responses").update({ status: input.status, admin_note: cleanMultiline(input.adminNote, 2000) || null, reviewed_by: admin.email, reviewed_at: nowIso() }).eq("id", input.id));
    await audit(env, { ...actor, action: "advice.response_reviewed", targetType: "advice_response", targetId: input.id, details: { status: input.status } });
    return { ok: true, message: "মতামতের অবস্থা হালনাগাদ হয়েছে।" };
  }

  // ---------- tasks ----------
  if (op === "task-create") {
    const title = clean(input.title, 200);
    if (title.length < 2) throw new ApiError(400, "কাজের শিরোনাম লিখুন।");
    const memberIds = Array.isArray(input.memberIds) ? [...new Set(input.memberIds.filter(isUuid))] : [];
    if (!memberIds.length) throw new ApiError(400, "অন্তত একজন সদস্য নির্বাচন করুন।");
    const valid = must(await env.db.from("executive_members").select("id").in("id", memberIds).eq("status", "approved"));
    if (valid.length !== memberIds.length) throw new ApiError(400, "শুধু অনুমোদিত সদস্যদের কাজ দেওয়া যায়।");
    const priority = ["low", "normal", "high", "urgent"].includes(input.priority) ? input.priority : "normal";
    const task = must(await env.db.from("executive_tasks").insert({ title, description: cleanMultiline(input.description, 6000), priority, due_date: isDate(input.dueDate) ? input.dueDate : null, created_by: admin.email }).select("id").single());
    must(await env.db.from("executive_task_assignments").insert(memberIds.map((memberId) => ({ task_id: task.id, member_id: memberId }))));
    await audit(env, { ...actor, action: "task.created", targetType: "task", targetId: task.id, details: { title, members: memberIds.length } });
    return { ok: true, message: "কাজ নির্ধারণ করা হয়েছে।" };
  }

  if (op === "task-delete") {
    if (!isUuid(input.id)) throw new ApiError(400, "কাজ শনাক্ত করা যায়নি।");
    const row = must(await env.db.from("executive_tasks").delete().eq("id", input.id).select("title"));
    await audit(env, { ...actor, action: "task.deleted", targetType: "task", targetId: input.id, details: { title: row?.[0]?.title } });
    return { ok: true, message: "কাজটি মুছে ফেলা হয়েছে।" };
  }

  if (op === "task-review") {
    if (!isUuid(input.assignmentId)) throw new ApiError(404, "কাজটি পাওয়া যায়নি।");
    const assignment = must(await env.db.from("executive_task_assignments").select("*").eq("id", input.assignmentId).maybeSingle());
    if (!assignment) throw new ApiError(404, "কাজটি পাওয়া যায়নি।");
    const note = cleanMultiline(input.note, 4000);
    if (input.decision === "complete") {
      if (assignment.status !== "submitted") throw new ApiError(409, "সদস্য সম্পন্নের রিপোর্ট জমা দেওয়ার পর অনুমোদন করা যাবে।");
      must(await env.db.from("executive_task_assignments").update({ status: "completed", completed_at: nowIso(), admin_note: note || null }).eq("id", assignment.id));
    } else if (input.decision === "return") {
      if (!note) throw new ApiError(400, "ফেরত পাঠানোর কারণ লিখুন।");
      must(await env.db.from("executive_task_assignments").update({ status: "returned", admin_note: note }).eq("id", assignment.id));
    } else if (input.decision === "comment") {
      if (!note) throw new ApiError(400, "মন্তব্য লিখুন।");
    } else {
      throw new ApiError(400, "সিদ্ধান্ত সঠিক নয়।");
    }
    if (note) must(await env.db.from("executive_task_updates").insert({ assignment_id: assignment.id, author_type: "admin", author_label: "অ্যাডমিন", note }));
    await audit(env, { ...actor, action: `task.review_${input.decision}`, targetType: "task_assignment", targetId: assignment.id });
    return { ok: true, message: "কাজের অবস্থা হালনাগাদ হয়েছে।" };
  }

  // ---------- reports ----------
  if (op === "report-review") {
    if (!isUuid(input.id) || !["reviewed", "needs_changes", "accepted"].includes(input.status)) throw new ApiError(400, "তথ্য সঠিক নয়।");
    must(await env.db.from("executive_reports").update({ status: input.status, admin_note: cleanMultiline(input.adminNote, 2000) || null, reviewed_by: admin.email, reviewed_at: nowIso() }).eq("id", input.id));
    await audit(env, { ...actor, action: "report.reviewed", targetType: "report", targetId: input.id, details: { status: input.status } });
    return { ok: true, message: "রিপোর্টের অবস্থা হালনাগাদ হয়েছে।" };
  }

  // ---------- messages ----------
  if (op === "message-send") {
    const body = cleanMultiline(input.body, 4000);
    if (!body) throw new ApiError(400, "বার্তা লিখুন।");
    const targets = input.memberId === "all-approved"
      ? must(await env.db.from("executive_members").select("id").eq("status", "approved")).map((m) => m.id)
      : [input.memberId].filter(isUuid);
    if (!targets.length) throw new ApiError(400, "প্রাপক সদস্য নির্বাচন করুন।");
    must(await env.db.from("executive_messages").insert(targets.map((memberId) => ({ member_id: memberId, sender_type: "admin", sender_label: "অ্যাডমিন", subject: clean(input.subject, 200) || null, body, important: Boolean(input.important) }))));
    await audit(env, { ...actor, action: "message.sent_to_members", targetType: "member", targetId: targets.length === 1 ? targets[0] : null, details: { recipients: targets.length, important: Boolean(input.important) } });
    return { ok: true, message: "বার্তা পাঠানো হয়েছে।" };
  }

  if (op === "message-mark-read") {
    if (!isUuid(input.memberId)) throw new ApiError(400, "সদস্য শনাক্ত করা যায়নি।");
    must(await env.db.from("executive_messages").update({ read_at: nowIso() }).eq("member_id", input.memberId).eq("sender_type", "member").is("read_at", null));
    return { ok: true };
  }

  // ---------- finance ----------
  if (op === "finance-create") {
    const title = clean(input.title, 200);
    const amount = Number(input.amount);
    const required = Math.max(2, Math.min(10, Math.round(Number(input.requiredApprovals) || 2)));
    if (title.length < 2 || !Number.isFinite(amount) || amount <= 0 || amount > 100000000) throw new ApiError(400, "শিরোনাম ও সঠিক টাকার পরিমাণ দিন।");
    const row = must(await env.db.from("executive_financial_requests").insert({ title, purpose: cleanMultiline(input.purpose, 4000), amount, requested_by_type: "admin", requested_by: admin.email, requested_by_label: admin.email, required_approvals: required }).select("id").single());
    await audit(env, { ...actor, action: "finance.request_created", targetType: "financial_request", targetId: row.id, details: { title, amount, required_approvals: required } });
    return { ok: true, message: `আর্থিক প্রস্তাব তৈরি হয়েছে। কার্যকর হতে প্রস্তাবকারী ছাড়া অন্য ${required.toLocaleString("bn-BD")} জন অ্যাডমিনের অনুমোদন লাগবে।` };
  }

  if (op === "finance-decide") {
    if (!isUuid(input.id) || !["approve", "reject"].includes(input.decision)) throw new ApiError(400, "তথ্য সঠিক নয়।");
    const request = must(await env.db.from("executive_financial_requests").select("*").eq("id", input.id).maybeSingle());
    if (!request) throw new ApiError(404, "প্রস্তাব পাওয়া যায়নি।");
    if (request.status !== "pending") throw new ApiError(409, "এই প্রস্তাবের সিদ্ধান্ত আগেই হয়ে গেছে।");
    if (request.requested_by.toLowerCase() === admin.email.toLowerCase()) throw new ApiError(403, "নিজের তৈরি প্রস্তাব নিজে অনুমোদন করা যায় না।");
    const result = await env.db.from("executive_financial_approvals").insert({ request_id: request.id, approver: admin.email.toLowerCase(), decision: input.decision, note: cleanMultiline(input.note, 1000) || null });
    if (result.error?.code === "23505") throw new ApiError(409, "আপনি এই প্রস্তাবে আগেই সিদ্ধান্ত দিয়েছেন।");
    must(result);
    const updated = must(await env.db.from("executive_financial_requests").select("status").eq("id", request.id).single());
    await audit(env, { ...actor, action: `finance.${input.decision}`, targetType: "financial_request", targetId: request.id, details: { resulting_status: updated.status } });
    return { ok: true, message: updated.status === "approved" ? "প্রয়োজনীয় সংখ্যক অনুমোদন সম্পন্ন; প্রস্তাবটি অনুমোদিত।" : updated.status === "rejected" ? "প্রস্তাবটি বাতিল হয়েছে।" : "আপনার অনুমোদন রেকর্ড হয়েছে; আরও অনুমোদন প্রয়োজন।" };
  }

  // ---------- settings ----------
  if (op === "config-save") {
    const config = { requireActivationCode: Boolean(input.requireActivationCode), updatedAt: nowIso(), updatedBy: admin.email };
    const saved = await dbSetSetting("executive_config", config);
    if (!saved) throw new ApiError(503, "সেটিংস সংরক্ষণ করা যায়নি।");
    await audit(env, { ...actor, action: "config.updated", targetType: "config", details: { requireActivationCode: config.requireActivationCode } });
    return { ok: true, message: "সেটিংস সংরক্ষণ হয়েছে।" };
  }

  throw new ApiError(400, "কাজটি শনাক্ত করা যায়নি।");
}
