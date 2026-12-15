// Executive Member Management System - server-side API.
// All executive data is read and written here with the Supabase service role.
// The browser never talks to executive_* tables directly.
import crypto from "crypto";
import { createClient } from "@supabase/supabase-js";
import {
  MEMBER_PERMISSIONS,
  generateTempPassword,
  getExecutiveSecret,
  hashPassword,
  normalizeMobile,
  normalizeUsername,
  parseDataUrl,
  passwordProblemFor,
  safeFileName,
  signToken,
  verifyPassword,
  verifyToken,
} from "./executiveCore.js";

const FILE_BUCKET = "executive-files";
const PHOTO_BUCKET = "executive-photos";
const SESSION_TTL = 7 * 24 * 3600;
const PASSWORD_CHANGE_TTL = 15 * 60;
const TEMP_PASSWORD_DAYS = 7;
const MAX_FAILED = 5;
const LOCK_MINUTES = 30;

const STATUSES = ["active", "inactive", "suspended"];
const ADMIN_MESSAGE_KINDS = ["personal", "announcement", "notice", "task", "reminder"];
const MEMBER_MESSAGE_KINDS = ["general", "suggestion", "complaint"];
const NOTICE_CATEGORIES = ["notice", "announcement", "instruction", "meeting", "internal"];
const PHOTO_TYPES = new Map([["image/png", "png"], ["image/jpeg", "jpg"], ["image/webp", "webp"]]);

const MEMBER_PUBLIC_FIELDS = "id, serial_no, full_name, father_name, area, photo_url, designation, committee, term_label, full_name_en, father_name_en, designation_en, area_en";
const MEMBER_ADMIN_FIELDS = "id, serial_no, username, full_name, father_name, area, address, mobile, photo_url, designation, committee, term_label, full_name_en, father_name_en, designation_en, area_en, show_in_directory, login_enabled, status, permissions, password_hash, must_change_password, temp_password_expires_at, password_changed_at, failed_attempts, locked_until, session_version, suspended_at, suspended_by, last_login_at, notices_seen_at, extra, created_by, created_at, updated_at";

let dbClient = null;
// Tests inject an in-memory client; production always uses the service-role client below.
export function setExecutiveDbForTests(client) {
  dbClient = client;
}
export function getExecutiveDb() {
  if (dbClient) return dbClient;
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  dbClient = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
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
    if (result.error.code === "23505") {
      const detail = `${result.error.message || ""} ${result.error.details || ""}`;
      if (/username/i.test(detail)) throw new ApiError(409, "এই Username আগে থেকেই আরেকজন সদস্যের আছে। অন্য একটি Username দিন।");
      if (/mobile/i.test(detail)) throw new ApiError(409, "এই মোবাইল নম্বর আগে থেকেই আরেকজন সদস্যের আছে।");
      if (/serial/i.test(detail)) throw new ApiError(409, "এই ক্রমিক নম্বর আগে থেকেই ব্যবহৃত।");
      throw new ApiError(409, "এই তথ্য দিয়ে আগে থেকেই একটি রেকর্ড আছে।");
    }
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
    committee: m.committee || "",
    termLabel: m.term_label || "",
    fullNameEn: m.full_name_en || "",
    fatherNameEn: m.father_name_en || "",
    designationEn: m.designation_en || "",
    areaEn: m.area_en || "",
  };
}

function profileMember(m) {
  return {
    ...publicMember(m),
    username: m.username,
    mobile: m.mobile,
    address: m.address || "",
    status: m.status,
    permissions: m.permissions || [],
    memberSince: m.created_at,
    lastLoginAt: m.last_login_at,
    passwordChangedAt: m.password_changed_at,
    noticesSeenAt: m.notices_seen_at,
  };
}

function adminMember(m) {
  const { password_hash: passwordHash, ...rest } = m;
  delete rest.session_version;
  return {
    ...rest,
    has_password: Boolean(passwordHash),
    first_login_pending: Boolean(m.must_change_password),
    temp_password_expired: Boolean(m.must_change_password && m.temp_password_expires_at && Date.parse(m.temp_password_expires_at) < Date.now()),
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
    const env = { ...ctx, db, secret, ipHash: hashIp(ctx.ip, secret), userAgent: String(ctx.getHeader?.("user-agent") || "").slice(0, 300) };

    if (action === "exec-public-members" && ctx.method === "GET") return ctx.send(await publicMembers(env), 200, { "Cache-Control": "no-store" });
    if (["exec-verify-mobile", "exec-verify-identity", "exec-complete-setup"].includes(action)) {
      throw new ApiError(410, "নিজে নিজে নিবন্ধনের পদ্ধতি বন্ধ করা হয়েছে। অ্যাডমিনের দেওয়া Username ও অস্থায়ী পাসওয়ার্ড দিয়ে লগইন করুন।", "self_signup_removed");
    }
    if (action === "exec-login" && ctx.method === "POST") return ctx.send(await memberLogin(env, await ctx.parseBody()));
    if (action === "exec-first-password" && ctx.method === "POST") return ctx.send(await firstPassword(env, await ctx.parseBody()));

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

async function loadMember(env, id) {
  if (!isUuid(id)) return null;
  return must(await env.db.from("executive_members").select(MEMBER_ADMIN_FIELDS).eq("id", id).maybeSingle());
}

async function loadMemberByUsername(env, username) {
  return must(await env.db.from("executive_members").select(MEMBER_ADMIN_FIELDS).eq("username", username).maybeSingle());
}

function assertNotLocked(member) {
  if (member.locked_until && Date.parse(member.locked_until) > Date.now()) {
    throw new ApiError(423, "বারবার ভুল পাসওয়ার্ড দেওয়ায় অ্যাকাউন্টটি ৩০ মিনিটের জন্য বন্ধ আছে। পরে চেষ্টা করুন অথবা অ্যাডমিনের সঙ্গে যোগাযোগ করুন।", "locked");
  }
}

async function recordLogin(env, member, username, success, reason) {
  const result = await env.db.from("executive_login_history").insert({
    member_id: member?.id || null, username: username || null, success, reason: reason || null, ip_hash: env.ipHash, user_agent: env.userAgent || null,
  });
  if (result.error) console.error("[Executive login history]", result.error.message);
}

async function registerFailure(env, member, reason) {
  const attempts = (member.failed_attempts || 0) + 1;
  const patch = attempts >= MAX_FAILED
    ? { failed_attempts: 0, locked_until: new Date(Date.now() + LOCK_MINUTES * 60000).toISOString() }
    : { failed_attempts: attempts };
  await env.db.from("executive_members").update(patch).eq("id", member.id);
  await audit(env, { actorType: "public", action: "member.login_failed", targetType: "member", targetId: member.id, actorLabel: member.full_name, details: { reason, attempts, locked: Boolean(patch.locked_until) } });
}

// ===================== PUBLIC =====================
async function publicMembers(env) {
  const rows = must(await env.db.from("executive_members").select(MEMBER_PUBLIC_FIELDS).eq("show_in_directory", true).order("serial_no", { ascending: true }));
  return { members: rows.map(publicMember) };
}

function statusBlockMessage(member) {
  if (member.status === "suspended") return "আপনার অ্যাকাউন্টটি স্থগিত আছে। অ্যাডমিনের সঙ্গে যোগাযোগ করুন।";
  if (member.status !== "active" || !member.login_enabled) return "আপনার অ্যাকাউন্ট বর্তমানে নিষ্ক্রিয়। অ্যাডমিনের সঙ্গে যোগাযোগ করুন।";
  return null;
}

function newSession(env, member, sv = member.session_version) {
  return signToken({ t: "s", sub: member.id, sv }, SESSION_TTL, env.secret);
}

async function memberLogin(env, input) {
  await rateLimit(env, `login-ip:${env.ipHash || "unknown"}`, 20, 900);
  const username = normalizeUsername(input?.username);
  const password = String(input?.password || "");
  if (!username || !password) throw new ApiError(400, "Username ও পাসওয়ার্ড লিখুন।");
  await rateLimit(env, `login-user:${username}`, 10, 900);
  const member = await loadMemberByUsername(env, username);
  const generic = "Username অথবা পাসওয়ার্ড সঠিক নয়।";
  if (!member) {
    verifyPassword(password, null);
    await recordLogin(env, null, username, false, "unknown_username");
    throw new ApiError(401, generic);
  }
  try {
    assertNotLocked(member);
  } catch (error) {
    await recordLogin(env, member, username, false, "locked");
    throw error;
  }
  if (!verifyPassword(password, member.password_hash)) {
    if (member.password_hash) await registerFailure(env, member, "wrong_password");
    await recordLogin(env, member, username, false, member.password_hash ? "wrong_password" : "no_password");
    throw new ApiError(401, generic);
  }
  const blocked = statusBlockMessage(member);
  if (blocked) {
    await recordLogin(env, member, username, false, `status_${member.status}`);
    throw new ApiError(403, blocked, member.status === "suspended" ? "suspended" : "inactive");
  }
  if (member.must_change_password && member.temp_password_expires_at && Date.parse(member.temp_password_expires_at) < Date.now()) {
    await recordLogin(env, member, username, false, "temp_password_expired");
    throw new ApiError(403, "অস্থায়ী পাসওয়ার্ডের মেয়াদ শেষ হয়ে গেছে। অ্যাডমিনের কাছ থেকে নতুন অস্থায়ী পাসওয়ার্ড নিন।", "temp_expired");
  }

  await env.db.from("executive_members").update({ failed_attempts: 0, locked_until: null, ...(member.must_change_password ? {} : { last_login_at: nowIso() }) }).eq("id", member.id);
  if (member.must_change_password) {
    await recordLogin(env, member, username, true, "first_login_password_change");
    await audit(env, { actorType: "member", actorId: member.id, actorLabel: member.full_name, action: "member.first_login", targetType: "member", targetId: member.id });
    return {
      ok: true,
      mustChangePassword: true,
      changeToken: signToken({ t: "pc", sub: member.id, sv: member.session_version }, PASSWORD_CHANGE_TTL, env.secret),
      member: { fullName: member.full_name, username: member.username },
    };
  }
  await recordLogin(env, member, username, true, null);
  await audit(env, { actorType: "member", actorId: member.id, actorLabel: member.full_name, action: "member.login", targetType: "member", targetId: member.id });
  return { ok: true, token: newSession(env, member), member: profileMember(member) };
}

async function firstPassword(env, input) {
  const payload = verifyToken(input?.changeToken, "pc", env.secret);
  const expired = "সময়সীমা শেষ হয়েছে। Username ও অস্থায়ী পাসওয়ার্ড দিয়ে আবার লগইন করুন।";
  if (!payload) throw new ApiError(401, expired, "step_expired");
  const member = await loadMember(env, payload.sub);
  if (!member || member.session_version !== payload.sv || !member.must_change_password) throw new ApiError(401, expired, "step_expired");
  const blocked = statusBlockMessage(member);
  if (blocked) throw new ApiError(403, blocked, "inactive");
  const password = String(input?.newPassword || "");
  if (password !== String(input?.confirmPassword || "")) throw new ApiError(400, "দুটি পাসওয়ার্ড মেলেনি।");
  const problem = passwordProblemFor(password, member);
  if (problem) throw new ApiError(400, problem);
  if (verifyPassword(password, member.password_hash)) throw new ApiError(400, "অস্থায়ী পাসওয়ার্ডটি আবার ব্যবহার করা যাবে না। নিজের নতুন পাসওয়ার্ড দিন।");
  const sv = member.session_version + 1;
  const now = nowIso();
  const updated = must(await env.db.from("executive_members").update({
    password_hash: hashPassword(password), must_change_password: false, temp_password_expires_at: null, password_changed_at: now,
    last_login_at: now, session_version: sv, failed_attempts: 0, locked_until: null,
  }).eq("id", member.id).eq("session_version", member.session_version).select(MEMBER_ADMIN_FIELDS));
  if (!updated?.length) throw new ApiError(409, expired, "step_expired");
  await recordLogin(env, member, member.username, true, "first_password_set");
  await audit(env, { actorType: "member", actorId: member.id, actorLabel: member.full_name, action: "member.first_password_set", targetType: "member", targetId: member.id });
  return { ok: true, message: "নতুন পাসওয়ার্ড সংরক্ষিত হয়েছে। স্বাগতম!", token: newSession(env, member, sv), member: profileMember(updated[0]) };
}

// ===================== MEMBER =====================
async function requireMember(env) {
  const header = env.getHeader("authorization") || "";
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  const payload = verifyToken(token, "s", env.secret);
  if (!payload) throw new ApiError(401, "সেশনের মেয়াদ শেষ হয়েছে। আবার লগইন করুন।", "session_expired");
  const member = await loadMember(env, payload.sub);
  if (!member || member.session_version !== payload.sv) throw new ApiError(401, "সেশনের মেয়াদ শেষ হয়েছে। আবার লগইন করুন।", "session_expired");
  if (member.must_change_password) throw new ApiError(401, "প্রথমে নিজের নতুন পাসওয়ার্ড তৈরি করুন।", "session_expired");
  const blocked = statusBlockMessage(member);
  if (blocked) throw new ApiError(403, blocked, "inactive");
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

  if (op === "task-decline") {
    if (!isUuid(input.assignmentId)) throw new ApiError(404, "কাজটি পাওয়া যায়নি।");
    const assignment = must(await env.db.from("executive_task_assignments").select("*").eq("id", input.assignmentId).eq("member_id", member.id).maybeSingle());
    if (!assignment) throw new ApiError(404, "কাজটি পাওয়া যায়নি।");
    if (assignment.status !== "assigned") throw new ApiError(409, "শুধু নতুন কাজ প্রত্যাখ্যান করা যায়।");
    const reason = cleanMultiline(input.reason, 1000);
    if (reason.length < 3) throw new ApiError(400, "কাজটি কেন নিতে পারছেন না, সংক্ষেপে লিখুন।");
    must(await env.db.from("executive_task_assignments").update({ status: "declined", decline_reason: reason, declined_at: nowIso() }).eq("id", assignment.id));
    await env.db.from("executive_task_updates").insert({ assignment_id: assignment.id, author_type: "member", author_label: member.full_name, note: `কাজটি প্রত্যাখ্যান করা হয়েছে: ${reason}` });
    await audit(env, { ...actor, action: "task.declined", targetType: "task_assignment", targetId: assignment.id, details: { reason } });
    return { ok: true, message: "কাজটি প্রত্যাখ্যানের কারণসহ অ্যাডমিনকে জানানো হয়েছে।" };
  }

  if (op === "mark-notices-seen") {
    must(await env.db.from("executive_members").update({ notices_seen_at: nowIso() }).eq("id", member.id));
    return { ok: true };
  }

  if (op === "task-accept" || op === "task-update") {
    if (!isUuid(input.assignmentId)) throw new ApiError(404, "কাজটি পাওয়া যায়নি।");
    const assignment = must(await env.db.from("executive_task_assignments").select("*").eq("id", input.assignmentId).eq("member_id", member.id).maybeSingle());
    if (!assignment) throw new ApiError(404, "কাজটি পাওয়া যায়নি।");
    if (assignment.status === "completed") throw new ApiError(409, "এই কাজটি ইতিমধ্যে সম্পন্ন হিসেবে অনুমোদিত হয়েছে।");
    if (assignment.status === "declined") throw new ApiError(409, "এই কাজটি আপনি প্রত্যাখ্যান করেছেন। প্রয়োজনে অ্যাডমিনকে জানান।");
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
    const kind = MEMBER_MESSAGE_KINDS.includes(input.kind) ? input.kind : "general";
    must(await env.db.from("executive_messages").insert({ member_id: member.id, sender_type: "member", sender_label: member.full_name, subject: clean(input.subject, 200) || null, body, important: Boolean(input.important), task_id: taskId, kind }));
    await audit(env, { ...actor, action: "message.sent_to_admin", targetType: "member", targetId: member.id, details: { kind } });
    return { ok: true, message: "বার্তা পাঠানো হয়েছে।" };
  }

  if (op === "mark-read") {
    must(await env.db.from("executive_messages").update({ read_at: nowIso() }).eq("member_id", member.id).eq("sender_type", "admin").is("read_at", null));
    return { ok: true };
  }

  if (op === "change-password") {
    if (!verifyPassword(input.currentPassword, member.password_hash)) throw new ApiError(400, "বর্তমান পাসওয়ার্ড সঠিক নয়।");
    if (String(input.newPassword || "") !== String(input.confirmPassword || "")) throw new ApiError(400, "নতুন পাসওয়ার্ড দুটি মেলেনি।");
    const problem = passwordProblemFor(input.newPassword, member);
    if (problem) throw new ApiError(400, problem);
    if (String(input.newPassword) === String(input.currentPassword)) throw new ApiError(400, "নতুন পাসওয়ার্ড বর্তমান পাসওয়ার্ড থেকে আলাদা হতে হবে।");
    const sv = member.session_version + 1;
    must(await env.db.from("executive_members").update({ password_hash: hashPassword(input.newPassword), password_changed_at: nowIso(), session_version: sv }).eq("id", member.id));
    await audit(env, { ...actor, action: "member.password_changed", targetType: "member", targetId: member.id });
    return { ok: true, message: "পাসওয়ার্ড পরিবর্তন হয়েছে। অন্য সব ডিভাইস থেকে লগআউট করা হয়েছে।", token: newSession(env, member, sv) };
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
  const [members, notices, adviceRequests, adviceResponses, tasks, assignments, updates, reports, messages, finRequests, finApprovals, auditLog, loginHistory] = await Promise.all([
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
    env.db.from("executive_login_history").select("id, member_id, username, success, reason, created_at").order("created_at", { ascending: false }).limit(500),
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
    loginHistory: must(loginHistory),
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
  if (!partial || input.username !== undefined) {
    const username = normalizeUsername(input.username);
    if (!username) errors.push("Username ৩–৩২ অক্ষরের হবে; শুধু ইংরেজি ছোট হাতের অক্ষর, সংখ্যা, ডট (.), ড্যাশ (-) বা আন্ডারস্কোর (_) ব্যবহার করুন।");
    else set("username", username);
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
  if (input.address !== undefined) set("address", clean(input.address, 300) || null);
  for (const [key, column, max] of [["designation", "designation", 120], ["committee", "committee", 120], ["termLabel", "term_label", 60], ["fullNameEn", "full_name_en", 120], ["fatherNameEn", "father_name_en", 120], ["designationEn", "designation_en", 120], ["areaEn", "area_en", 120]]) {
    if (input[key] !== undefined) set(column, clean(input[key], max) || null);
  }
  if (input.showInDirectory !== undefined) set("show_in_directory", Boolean(input.showInDirectory));
  if (errors.length) throw new ApiError(400, errors.join(" "));
  return out;
}

function tempPasswordPatch(member) {
  const password = generateTempPassword();
  const expiresAt = new Date(Date.now() + TEMP_PASSWORD_DAYS * 86400000).toISOString();
  return {
    password,
    expiresAt,
    patch: {
      password_hash: hashPassword(password), must_change_password: true, temp_password_expires_at: expiresAt,
      failed_attempts: 0, locked_until: null, session_version: (member?.session_version || 0) + 1,
    },
  };
}

async function resolveTargets(env, input) {
  if (input.target === "all-active" || input.memberId === "all-active") {
    return must(await env.db.from("executive_members").select("id").eq("status", "active")).map((m) => m.id);
  }
  if (input.target === "pending-work") {
    const open = must(await env.db.from("executive_task_assignments").select("member_id").in("status", ["assigned", "accepted", "in_progress", "returned"]));
    const ids = [...new Set(open.map((a) => a.member_id))];
    if (!ids.length) return [];
    return must(await env.db.from("executive_members").select("id").in("id", ids).eq("status", "active")).map((m) => m.id);
  }
  const ids = Array.isArray(input.memberIds) ? input.memberIds : [input.memberId];
  const wanted = [...new Set(ids.filter(isUuid))];
  if (!wanted.length) return [];
  return must(await env.db.from("executive_members").select("id").in("id", wanted)).map((m) => m.id);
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
    const status = STATUSES.includes(input.status) ? input.status : "active";
    const id = crypto.randomUUID();
    const photo = await savePhoto(env, id, input.photo);
    const temp = tempPasswordPatch(null);
    const row = must(await env.db.from("executive_members").insert({
      id, show_in_directory: true, ...fields, ...temp.patch, session_version: 1, status, login_enabled: true, photo_url: photo ?? null, created_by: admin.email,
    }).select(MEMBER_ADMIN_FIELDS).single());
    await audit(env, { ...actor, action: "member.created", targetType: "member", targetId: id, details: { serial_no: row.serial_no, name: row.full_name, username: row.username, status } });
    return {
      ok: true, member: adminMember(row), message: "নির্বাহী সদস্য যুক্ত হয়েছে।",
      credentials: { name: row.full_name, username: row.username, password: temp.password, expiresAt: temp.expiresAt },
    };
  }

  if (op === "member-update") {
    const member = await memberOrFail();
    const fields = memberFields(input, { partial: true });
    const photo = await savePhoto(env, member.id, input.photo);
    if (photo !== undefined) fields.photo_url = photo;
    // A new username invalidates existing sessions.
    if (fields.username && fields.username !== member.username) fields.session_version = member.session_version + 1;
    const row = must(await env.db.from("executive_members").update(fields).eq("id", member.id).select(MEMBER_ADMIN_FIELDS).single());
    const changed = Object.keys(fields).filter((key) => key !== "session_version" && JSON.stringify(fields[key]) !== JSON.stringify(member[key]));
    await audit(env, { ...actor, action: "member.updated", targetType: "member", targetId: member.id, details: { changed } });
    return { ok: true, member: adminMember(row), message: "সদস্যের তথ্য হালনাগাদ হয়েছে।" };
  }

  if (op === "member-delete") {
    const member = await memberOrFail();
    must(await env.db.from("executive_members").delete().eq("id", member.id));
    await audit(env, { ...actor, action: "member.deleted", targetType: "member", targetId: member.id, details: { serial_no: member.serial_no, name: member.full_name, username: member.username, status: member.status } });
    return { ok: true, message: "সদস্য মুছে ফেলা হয়েছে।" };
  }

  if (op === "member-set-status") {
    const member = await memberOrFail();
    const status = input.status;
    if (!STATUSES.includes(status)) throw new ApiError(400, "অবস্থা সঠিক নয়।");
    if (member.status === status) throw new ApiError(409, "সদস্য ইতিমধ্যে এই অবস্থায় আছেন।");
    const reason = clean(input.reason, 500);
    const patch = { status, login_enabled: true };
    if (status !== "active") patch.session_version = member.session_version + 1;
    if (status === "suspended") Object.assign(patch, { suspended_at: nowIso(), suspended_by: admin.email, extra: { ...(member.extra || {}), suspension_reason: reason || null } });
    else Object.assign(patch, { suspended_at: null, suspended_by: null });
    if (status === "active") Object.assign(patch, { failed_attempts: 0, locked_until: null });
    must(await env.db.from("executive_members").update(patch).eq("id", member.id));
    await audit(env, { ...actor, action: `member.status_${status}`, targetType: "member", targetId: member.id, details: { from: member.status, reason: reason || undefined } });
    const labels = { active: "সক্রিয় করা হয়েছে", inactive: "নিষ্ক্রিয় করা হয়েছে", suspended: "স্থগিত করা হয়েছে" };
    const needsPassword = status === "active" && !member.password_hash;
    return { ok: true, needsPassword, message: `অ্যাকাউন্ট ${labels[status]}।${needsPassword ? " সদস্যের এখনও পাসওয়ার্ড নেই — “পাসওয়ার্ড রিসেট” দিয়ে অস্থায়ী পাসওয়ার্ড তৈরি করুন।" : ""}` };
  }

  if (op === "member-reset-password") {
    const member = await memberOrFail();
    const temp = tempPasswordPatch(member);
    must(await env.db.from("executive_members").update(temp.patch).eq("id", member.id));
    await audit(env, { ...actor, action: "member.password_reset", targetType: "member", targetId: member.id, details: { expires_at: temp.expiresAt } });
    return {
      ok: true,
      message: member.status === "active" ? "নতুন অস্থায়ী পাসওয়ার্ড তৈরি হয়েছে। সদস্য আগের সব ডিভাইস থেকে লগআউট হয়েছেন।" : "অস্থায়ী পাসওয়ার্ড তৈরি হয়েছে। সদস্য লগইন করতে পারবেন অ্যাকাউন্ট সক্রিয় করার পর।",
      credentials: { name: member.full_name, username: member.username, password: temp.password, expiresAt: temp.expiresAt },
    };
  }

  if (op === "member-activity") {
    const member = await memberOrFail();
    const [logins, actions] = await Promise.all([
      env.db.from("executive_login_history").select("id, success, reason, user_agent, created_at").eq("member_id", member.id).order("created_at", { ascending: false }).limit(100),
      env.db.from("executive_audit_log").select("id, actor_type, actor_label, action, details, created_at").or(`target_id.eq.${member.id},actor_id.eq.${member.id}`).order("created_at", { ascending: false }).limit(200),
    ]);
    return { ok: true, logins: must(logins), activity: must(actions) };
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
    const valid = must(await env.db.from("executive_members").select("id").in("id", memberIds).eq("status", "active"));
    if (valid.length !== memberIds.length) throw new ApiError(400, "শুধু সক্রিয় সদস্যদের কাজ দেওয়া যায়।");
    const priority = ["low", "normal", "high", "urgent"].includes(input.priority) ? input.priority : "normal";
    const task = must(await env.db.from("executive_tasks").insert({ title, description: cleanMultiline(input.description, 6000), priority, due_date: isDate(input.dueDate) ? input.dueDate : null, created_by: admin.email }).select("id").single());
    must(await env.db.from("executive_task_assignments").insert(memberIds.map((memberId) => ({ task_id: task.id, member_id: memberId }))));
    // New-task notification in each member's inbox.
    must(await env.db.from("executive_messages").insert(memberIds.map((memberId) => ({
      member_id: memberId, sender_type: "admin", sender_label: "অ্যাডমিন", kind: "task", task_id: task.id, important: priority === "urgent" || priority === "high",
      subject: "নতুন দায়িত্ব", body: `আপনাকে একটি নতুন কাজ দেওয়া হয়েছে: ${title}${isDate(input.dueDate) ? ` (শেষ তারিখ ${input.dueDate})` : ""}। ড্যাশবোর্ডের “আমার কাজ” থেকে গ্রহণ বা প্রত্যাখ্যান করুন।`,
    }))));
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
  if (op === "message-send" || op === "reminder-send") {
    const body = cleanMultiline(input.body, 4000);
    if (!body) throw new ApiError(400, "বার্তা লিখুন।");
    const kind = op === "reminder-send" ? "reminder" : (ADMIN_MESSAGE_KINDS.includes(input.kind) ? input.kind : "personal");
    const targets = await resolveTargets(env, input);
    if (!targets.length) throw new ApiError(400, input.target === "pending-work" ? "এখন কারও হাতে চলমান কাজ নেই।" : "প্রাপক সদস্য নির্বাচন করুন।");
    const subject = clean(input.subject, 200) || (kind === "reminder" ? "রিমাইন্ডার" : null);
    must(await env.db.from("executive_messages").insert(targets.map((memberId) => ({ member_id: memberId, sender_type: "admin", sender_label: "অ্যাডমিন", subject, body, kind, important: Boolean(input.important) || kind === "notice" }))));
    await audit(env, { ...actor, action: kind === "reminder" ? "message.reminder_sent" : "message.sent_to_members", targetType: "member", targetId: targets.length === 1 ? targets[0] : null, details: { recipients: targets.length, kind, important: Boolean(input.important) } });
    return { ok: true, message: `${targets.length.toLocaleString("bn-BD")} জন সদস্যের কাছে বার্তা পাঠানো হয়েছে।` };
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

  throw new ApiError(400, "কাজটি শনাক্ত করা যায়নি।");
}
