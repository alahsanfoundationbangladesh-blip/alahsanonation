import { getApiUrl } from "./apiConfig";

const SESSION_KEY = "ahf_executive_session";

export function getExecutiveSession() {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    return parsed?.token ? parsed : null;
  } catch {
    return null;
  }
}

export function saveExecutiveSession(session) {
  try {
    if (session?.token) localStorage.setItem(SESSION_KEY, JSON.stringify(session));
    else localStorage.removeItem(SESSION_KEY);
  } catch {
    /* storage unavailable */
  }
}

export class ExecutiveApiError extends Error {
  constructor(message, status, code) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function request(action, { method = "GET", body, token, adminUser } = {}) {
  const headers = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (token) headers.Authorization = `Bearer ${token}`;
  if (adminUser) {
    if (adminUser.token) headers.Authorization = `Bearer ${adminUser.token}`;
    if (adminUser.email) headers["x-admin-email"] = adminUser.email;
  }
  let response;
  try {
    response = await fetch(getApiUrl(action), { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined, cache: "no-store" });
  } catch {
    throw new ExecutiveApiError("সার্ভারের সঙ্গে সংযোগ করা যায়নি। ইন্টারনেট সংযোগ দেখে আবার চেষ্টা করুন।", 0);
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new ExecutiveApiError(data.error || "অনুরোধটি সম্পন্ন করা যায়নি।", response.status, data.code);
  return data;
}

export const executiveApi = {
  publicMembers: () => request("exec-public-members"),
  verifyMobile: (mobile) => request("exec-verify-mobile", { method: "POST", body: { mobile } }),
  verifyIdentity: (payload) => request("exec-verify-identity", { method: "POST", body: payload }),
  completeSetup: (payload) => request("exec-complete-setup", { method: "POST", body: payload }),
  login: (mobile, password) => request("exec-login", { method: "POST", body: { mobile, password } }),
  me: (token) => request("exec-me", { token }),
  member: (token, payload) => request("exec-member", { method: "POST", token, body: payload }),
  adminData: (adminUser) => request("exec-admin-data", { adminUser }),
  admin: (adminUser, payload) => request("exec-admin", { method: "POST", adminUser, body: payload }),
};

const IMAGE_TYPES = new Set(["image/png", "image/jpeg", "image/webp"]);

async function compressImage(file, maxBytes, maxSide) {
  if (typeof createImageBitmap !== "function") return file;
  const bitmap = await createImageBitmap(file);
  let scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  let blob = null;
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/webp", 0.85 - attempt * 0.05));
    if (blob && blob.size <= maxBytes) break;
    scale *= 0.8;
  }
  bitmap.close?.();
  if (!blob || blob.size > maxBytes) throw new Error("ছবিটি ছোট করা যায়নি। অন্য একটি ছবি দিন।");
  return blob;
}

function readAsDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error("ফাইলটি পড়া যায়নি।"));
    reader.readAsDataURL(blob);
  });
}

// Evidence / report attachment: images are compressed, PDFs must be 2 MB or smaller.
export async function fileToAttachment(file) {
  if (file.type === "application/pdf") {
    if (file.size > 2 * 1024 * 1024) throw new Error(`${file.name}: PDF ফাইল ২ মেগাবাইটের মধ্যে রাখুন।`);
    return { name: file.name, dataUrl: await readAsDataUrl(file) };
  }
  if (!IMAGE_TYPES.has(file.type)) throw new Error(`${file.name}: শুধু PNG, JPEG, WebP ছবি অথবা PDF দেওয়া যাবে।`);
  if (file.size > 15 * 1024 * 1024) throw new Error(`${file.name}: ছবিটি অনেক বড়।`);
  const blob = file.size > 700 * 1024 ? await compressImage(file, 700 * 1024, 1800) : file;
  const name = blob === file ? file.name : file.name.replace(/\.[^.]+$/, "") + ".webp";
  return { name, dataUrl: await readAsDataUrl(blob) };
}

export async function fileToPhoto(file) {
  if (!IMAGE_TYPES.has(file.type)) throw new Error("PNG, JPEG বা WebP ছবি নির্বাচন করুন।");
  const blob = file.size > 250 * 1024 ? await compressImage(file, 250 * 1024, 800) : file;
  return readAsDataUrl(blob);
}
