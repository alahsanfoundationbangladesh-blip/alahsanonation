/* eslint-disable react/prop-types */
import { useCallback, useEffect, useMemo, useState } from "react";
import toast from "react-hot-toast";
import {
  FiAlertTriangle, FiBell, FiCheck, FiCheckSquare, FiCopy, FiDollarSign, FiEdit2, FiEye, FiFileText, FiKey,
  FiList, FiLock, FiMessageCircle, FiMessageSquare, FiPlus, FiRefreshCw, FiSettings, FiTrash2, FiUnlock, FiUsers, FiX,
} from "react-icons/fi";
import { executiveApi, fileToPhoto } from "../../utils/executiveApi";
import {
  ADVICE_KIND, Attachments, Badge, EmptyState, MEMBER_STATUS, MemberAvatar, Modal, NOTICE_CATEGORY, PRIORITY, REVIEW_STATUS, TASK_STATUS,
  bnNumber, formatDate, inputClass, labelClass, primaryButton, secondaryButton,
} from "./ui";

const SUB_TABS = [
  ["members", "সদস্য ও অনুমোদন", FiUsers],
  ["notices", "নোটিশ", FiBell],
  ["advice", "পরামর্শ", FiMessageSquare],
  ["tasks", "কাজ", FiCheckSquare],
  ["reports", "রিপোর্ট", FiFileText],
  ["messages", "বার্তা", FiMessageCircle],
  ["finance", "আর্থিক অনুমোদন", FiDollarSign],
  ["audit", "অডিট লগ", FiList],
  ["settings", "সেটিংস", FiSettings],
];

const STATUS_FILTERS = [
  ["all", "সব সদস্য"],
  ["pending_verification", "Pending Verification"],
  ["pending_approval", "Pending Approval"],
  ["approved", "Approved Members"],
  ["rejected", "Rejected Members"],
  ["suspended", "Suspended Members"],
];

const PERMISSION_LABELS = { finance_propose: "আর্থিক প্রস্তাব জমা দিতে পারবেন (অনুমোদন নয়)" };

const emptyMember = { serialNo: "", fullName: "", fatherName: "", mobile: "", area: "", designation: "", showInDirectory: true, loginEnabled: true, photo: undefined };

export default function ExecutiveAdmin({ adminUser }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [sub, setSub] = useState("members");
  const [busy, setBusy] = useState(false);
  const [codeInfo, setCodeInfo] = useState(null);

  const load = useCallback(async () => {
    try {
      setData(await executiveApi.adminData(adminUser));
      setError("");
    } catch (err) {
      setError(err.message);
    }
  }, [adminUser]);

  useEffect(() => { load(); }, [load]);

  const act = useCallback(async (payload, { confirm, after } = {}) => {
    if (confirm && !window.confirm(confirm)) return false;
    setBusy(true);
    try {
      const result = await executiveApi.admin(adminUser, payload);
      if (result.code) setCodeInfo({ code: result.code, expiresAt: result.expiresAt, message: result.message });
      else if (result.message) toast.success(result.message);
      after?.(result);
      await load();
      return true;
    } catch (err) {
      toast.error(err.message);
      return false;
    } finally {
      setBusy(false);
    }
  }, [adminUser, load]);

  const membersById = useMemo(() => new Map((data?.members || []).map((m) => [m.id, m])), [data]);
  const counts = useMemo(() => {
    const c = { all: 0 };
    for (const m of data?.members || []) { c.all += 1; c[m.status] = (c[m.status] || 0) + 1; }
    return c;
  }, [data]);
  const badges = useMemo(() => {
    if (!data) return {};
    return {
      members: counts.pending_approval || 0,
      advice: data.adviceResponses.filter((r) => r.status === "submitted").length,
      tasks: data.assignments.filter((a) => a.status === "submitted").length,
      reports: data.reports.filter((r) => r.status === "submitted").length,
      messages: data.messages.filter((m) => m.sender_type === "member" && !m.read_at).length,
      finance: data.financialRequests.filter((r) => r.status === "pending").length,
    };
  }, [data, counts]);

  if (!data) {
    return error ? (
      <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 p-5 text-rose-800">
        <p className="flex items-center gap-2 font-semibold"><FiAlertTriangle aria-hidden="true" /> নির্বাহী সদস্য ব্যবস্থা লোড করা যায়নি</p>
        <p className="mt-1 text-sm">{error}</p>
        <button type="button" onClick={load} className={`${secondaryButton} mt-4`}>আবার চেষ্টা করুন</button>
      </div>
    ) : <p className="py-8 text-center text-gray-500">তথ্য আনা হচ্ছে…</p>;
  }

  const ctx = { data, act, busy, membersById };

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-gray-800">১৩. নির্বাহী সদস্য ব্যবস্থাপনা</h2>
          <p className="mt-1 text-sm text-gray-600">সদস্য এন্ট্রি, পরিচয় যাচাই ও অনুমোদন, নোটিশ, কাজ, রিপোর্ট, যোগাযোগ এবং আর্থিক স্বচ্ছতা।</p>
        </div>
        <button type="button" onClick={load} className={`${secondaryButton} text-sm`}><FiRefreshCw aria-hidden="true" /> রিফ্রেশ</button>
      </div>

      <div className="-mx-1 mt-5 flex gap-2 overflow-x-auto px-1 pb-2" role="tablist" aria-label="নির্বাহী সদস্য ব্যবস্থাপনা">
        {SUB_TABS.map(([id, label, Icon]) => (
          <button key={id} type="button" role="tab" aria-selected={sub === id} onClick={() => setSub(id)}
            className={`inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-xl px-3.5 py-2 text-sm font-semibold transition ${sub === id ? "bg-primary text-white shadow" : "bg-gray-100 text-gray-700 hover:bg-gray-200"}`}>
            <Icon aria-hidden="true" /> {label}
            {badges[id] ? <span className={`rounded-full px-1.5 text-xs ${sub === id ? "bg-white/25" : "bg-rose-500 text-white"}`}>{bnNumber(badges[id])}</span> : null}
          </button>
        ))}
      </div>

      <div className="mt-5">
        {sub === "members" ? <Members {...ctx} counts={counts} /> : null}
        {sub === "notices" ? <Notices {...ctx} /> : null}
        {sub === "advice" ? <Advice {...ctx} /> : null}
        {sub === "tasks" ? <Tasks {...ctx} /> : null}
        {sub === "reports" ? <Reports {...ctx} /> : null}
        {sub === "messages" ? <Messages {...ctx} /> : null}
        {sub === "finance" ? <Finance {...ctx} adminEmail={adminUser?.email} /> : null}
        {sub === "audit" ? <Audit {...ctx} /> : null}
        {sub === "settings" ? <Settings {...ctx} /> : null}
      </div>

      {codeInfo ? (
        <Modal title="একবার ব্যবহারযোগ্য কোড" onClose={() => setCodeInfo(null)}>
          <p className="text-sm text-gray-700">{codeInfo.message}</p>
          <div className="mt-4 flex items-center justify-between gap-3 rounded-2xl border-2 border-dashed border-primary bg-gray-50 px-5 py-4">
            <code className="font-mono text-2xl font-bold tracking-widest text-gray-800">{codeInfo.code}</code>
            <button type="button" className={secondaryButton} onClick={() => navigator.clipboard?.writeText(codeInfo.code).then(() => toast.success("কোড কপি হয়েছে।"))}><FiCopy aria-hidden="true" /> কপি</button>
          </div>
          <p className="mt-3 text-xs text-gray-500">মেয়াদ: {formatDate(codeInfo.expiresAt, true)} পর্যন্ত। এই জানালা বন্ধ করলে কোডটি আর দেখা যাবে না; প্রয়োজনে নতুন কোড তৈরি করুন।</p>
        </Modal>
      ) : null}
    </div>
  );
}

function MemberForm({ initial, onSubmit, onCancel, busy }) {
  const [form, setForm] = useState(initial);
  const [preview, setPreview] = useState(initial.photoUrl || "");
  const set = (key) => (e) => setForm({ ...form, [key]: e.target.type === "checkbox" ? e.target.checked : e.target.value });
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); onSubmit(form); }}>
      <div className="grid gap-4 sm:grid-cols-[120px_1fr]">
        <label className={labelClass}>ক্রমিক নম্বর *<input value={form.serialNo} onChange={set("serialNo")} required inputMode="numeric" className={inputClass} /></label>
        <label className={labelClass}>সদস্যের নাম *<input value={form.fullName} onChange={set("fullName")} required className={inputClass} /></label>
      </div>
      <label className={labelClass}>পিতার নাম *<input value={form.fatherName} onChange={set("fatherName")} required className={inputClass} /></label>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className={labelClass}>মোবাইল নম্বর *<input value={form.mobile} onChange={set("mobile")} required inputMode="tel" placeholder="01XXXXXXXXX" className={inputClass} /></label>
        <label className={labelClass}>এলাকার নাম *<input value={form.area} onChange={set("area")} required className={inputClass} /></label>
      </div>
      <label className={labelClass}>পদবি (ঐচ্ছিক)<input value={form.designation || ""} onChange={set("designation")} className={inputClass} /></label>
      <div>
        <span className={labelClass}>সদস্যের ছবি (ঐচ্ছিক, পরেও যুক্ত করা যাবে)</span>
        <div className="mt-2 flex items-center gap-3">
          {preview ? <img src={preview} alt="" className="h-14 w-14 rounded-2xl object-cover" /> : <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gray-100 text-xs text-gray-400">ছবি নেই</div>}
          <label className={`${secondaryButton} cursor-pointer text-sm`}>ছবি নির্বাচন
            <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={async (e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (!file) return;
              try { const url = await fileToPhoto(file); setForm((f) => ({ ...f, photo: url })); setPreview(url); } catch (err) { toast.error(err.message); }
            }} />
          </label>
          {preview ? <button type="button" className="text-sm font-semibold text-rose-600" onClick={() => { setForm({ ...form, photo: null }); setPreview(""); }}>ছবি সরান</button> : null}
        </div>
      </div>
      <div className="space-y-2 rounded-xl bg-gray-50 p-3">
        <label className="flex items-center gap-2 text-sm text-gray-700"><input type="checkbox" checked={form.showInDirectory} onChange={set("showInDirectory")} className="checkbox checkbox-sm checkbox-primary" /> পাবলিক নির্বাহী সদস্য তালিকায় দেখাবে</label>
        <label className="flex items-center gap-2 text-sm text-gray-700"><input type="checkbox" checked={form.loginEnabled} onChange={set("loginEnabled")} className="checkbox checkbox-sm checkbox-primary" /> লগইন অনুমতি চালু</label>
      </div>
      <p className="text-xs text-gray-500">মোবাইল নম্বর কখনও পাবলিক পাতায় দেখানো হয় না।</p>
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCancel} className={secondaryButton}>বাতিল</button>
        <button type="submit" disabled={busy} className={primaryButton}>{busy ? "সংরক্ষণ হচ্ছে…" : "সংরক্ষণ করুন"}</button>
      </div>
    </form>
  );
}

function MemberActions({ m, act, busy, onEdit, onView }) {
  const btn = "inline-flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50";
  const ask = (text) => window.prompt(text) ?? null;
  return (
    <div className="flex flex-wrap gap-1.5">
      <button type="button" className={btn} onClick={onView}><FiEye aria-hidden="true" /> বিস্তারিত</button>
      <button type="button" className={btn} onClick={onEdit}><FiEdit2 aria-hidden="true" /> এডিট</button>
      {m.status === "pending_approval" ? (
        <>
          <button type="button" disabled={busy} className={`${btn} border-emerald-300 text-emerald-700`} onClick={() => act({ op: "member-approve", id: m.id }, { confirm: `${m.full_name}-এর আবেদন অনুমোদন করবেন?` })}><FiCheck aria-hidden="true" /> অনুমোদন</button>
          <button type="button" disabled={busy} className={`${btn} border-rose-300 text-rose-700`} onClick={() => { const reason = ask("বাতিলের কারণ (ঐচ্ছিক):"); if (reason !== null) act({ op: "member-reject", id: m.id, reason }); }}><FiX aria-hidden="true" /> বাতিল</button>
        </>
      ) : null}
      {m.status === "pending_verification" ? (
        <>
          <button type="button" disabled={busy} className={btn} onClick={() => act({ op: "member-issue-code", id: m.id })}><FiKey aria-hidden="true" /> অ্যাক্টিভেশন কোড</button>
          <button type="button" disabled={busy} className={`${btn} text-rose-700`} onClick={() => { const reason = ask("বাতিলের কারণ (ঐচ্ছিক):"); if (reason !== null) act({ op: "member-reject", id: m.id, reason }); }}><FiX aria-hidden="true" /> বাতিল</button>
        </>
      ) : null}
      {m.status === "rejected" ? <button type="button" disabled={busy} className={btn} onClick={() => act({ op: "member-reopen", id: m.id })}><FiRefreshCw aria-hidden="true" /> পুনরায় খুলুন</button> : null}
      {m.status === "approved" ? <button type="button" disabled={busy} className={btn} onClick={() => act({ op: "member-reset-password", id: m.id }, { confirm: "পাসওয়ার্ড রিসেট করলে সদস্য লগআউট হবেন এবং কোড দিয়ে আবার যাচাই করে নতুন পাসওয়ার্ড তৈরি করবেন। চালিয়ে যাবেন?" })}><FiKey aria-hidden="true" /> পাসওয়ার্ড রিসেট</button> : null}
      {m.status === "suspended"
        ? <button type="button" disabled={busy} className={`${btn} text-emerald-700`} onClick={() => act({ op: "member-reinstate", id: m.id })}><FiUnlock aria-hidden="true" /> পুনরায় চালু</button>
        : <button type="button" disabled={busy} className={`${btn} text-amber-700`} onClick={() => { const reason = ask("স্থগিতের কারণ (ঐচ্ছিক):"); if (reason !== null) act({ op: "member-suspend", id: m.id, reason }); }}><FiLock aria-hidden="true" /> স্থগিত</button>}
      <button type="button" disabled={busy} className={btn} onClick={() => act({ op: "member-set-login", id: m.id, enabled: !m.login_enabled })}>{m.login_enabled ? "লগইন বন্ধ" : "লগইন চালু"}</button>
      {m.locked ? <button type="button" disabled={busy} className={btn} onClick={() => act({ op: "member-unlock", id: m.id })}><FiUnlock aria-hidden="true" /> লক খুলুন</button> : null}
      <button type="button" disabled={busy} className={`${btn} text-rose-700`} onClick={() => act({ op: "member-delete", id: m.id }, { confirm: `${m.full_name}-কে স্থায়ীভাবে মুছে ফেলবেন? তাঁর কাজ, রিপোর্ট ও বার্তাও মুছে যাবে। অডিট লগ থেকে যাবে।` })}><FiTrash2 aria-hidden="true" /> মুছুন</button>
    </div>
  );
}

function Members({ data, act, busy, counts }) {
  const [filter, setFilter] = useState(counts.pending_approval ? "pending_approval" : "all");
  const [editing, setEditing] = useState(null);
  const [viewing, setViewing] = useState(null);
  const [q, setQ] = useState("");
  const list = data.members.filter((m) => (filter === "all" || m.status === filter)
    && (!q.trim() || [m.full_name, m.father_name, m.area, m.mobile, String(m.serial_no)].some((v) => String(v || "").toLowerCase().includes(q.trim().toLowerCase()))));
  const nextSerial = data.members.reduce((max, m) => Math.max(max, m.serial_no), 0) + 1;
  const viewed = viewing ? data.members.find((m) => m.id === viewing) : null;

  const toForm = (m) => ({ id: m.id, serialNo: String(m.serial_no), fullName: m.full_name, fatherName: m.father_name, mobile: m.mobile, area: m.area, designation: m.designation || "", showInDirectory: m.show_in_directory, loginEnabled: m.login_enabled, photoUrl: m.photo_url, photo: undefined });

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {STATUS_FILTERS.map(([id, label]) => (
            <button key={id} type="button" onClick={() => setFilter(id)} className={`rounded-full px-3 py-1.5 text-xs font-semibold ring-1 ring-inset ${filter === id ? "bg-gray-800 text-white ring-gray-800" : "bg-white text-gray-700 ring-gray-200 hover:bg-gray-50"}`}>
              {label} ({bnNumber(counts[id] || 0)})
            </button>
          ))}
        </div>
        <button type="button" onClick={() => setEditing({ ...emptyMember, serialNo: String(nextSerial) })} className={primaryButton}><FiPlus aria-hidden="true" /> নতুন সদস্য</button>
      </div>
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="নাম, এলাকা, মোবাইল বা ক্রমিক দিয়ে খুঁজুন" className={`${inputClass} mt-4`} aria-label="সদস্য খুঁজুন" />

      <div className="mt-4 space-y-3">
        {list.length ? list.map((m) => (
          <article key={m.id} className="rounded-2xl border border-gray-100 bg-white p-4 shadow-sm">
            <div className="flex flex-wrap items-start gap-3">
              <MemberAvatar member={m} size="h-12 w-12" text="text-base" />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-md bg-gray-100 px-1.5 text-xs font-bold text-gray-600">#{bnNumber(m.serial_no)}</span>
                  <h3 className="font-bold text-gray-800">{m.full_name}</h3>
                  <Badge map={MEMBER_STATUS} value={m.status} />
                  {!m.login_enabled ? <span className="rounded-full bg-gray-800 px-2 py-0.5 text-xs font-semibold text-white">লগইন বন্ধ</span> : null}
                  {m.locked ? <span className="rounded-full bg-rose-600 px-2 py-0.5 text-xs font-semibold text-white">সাময়িক লক</span> : null}
                  {!m.show_in_directory ? <span className="rounded-full bg-gray-100 px-2 py-0.5 text-xs text-gray-600">তালিকায় লুকানো</span> : null}
                </div>
                <p className="mt-1 text-sm text-gray-600">পিতা: {m.father_name} · {m.area} · {m.mobile}{m.designation ? ` · ${m.designation}` : ""}</p>
                {m.status === "pending_approval" ? (
                  <p className={`mt-1 text-xs font-semibold ${m.verified_with_code ? "text-emerald-700" : "text-amber-700"}`}>
                    {m.verified_with_code ? "অ্যাক্টিভেশন কোড দিয়ে যাচাই করেছেন" : "কোড ছাড়া আবেদন — অনুমোদনের আগে ফোনে বা সরাসরি পরিচয় নিশ্চিত করুন"} · জমা: {formatDate(m.submitted_at, true)}
                  </p>
                ) : null}
              </div>
            </div>
            <div className="mt-3"><MemberActions m={m} act={act} busy={busy} onEdit={() => setEditing(toForm(m))} onView={() => setViewing(m.id)} /></div>
          </article>
        )) : <EmptyState icon={FiUsers} title={data.members.length ? "এই তালিকায় কোনো সদস্য নেই" : "এখনও কোনো নির্বাহী সদস্য এন্ট্রি করা হয়নি"} text={data.members.length ? "" : "“নতুন সদস্য” বোতামে চাপ দিয়ে প্রথম সদস্য যুক্ত করুন।"} />}
      </div>

      {editing ? (
        <Modal title={editing.id ? "সদস্যের তথ্য এডিট" : "নতুন নির্বাহী সদস্য"} onClose={() => setEditing(null)}>
          <MemberForm initial={editing} busy={busy} onCancel={() => setEditing(null)} onSubmit={async (form) => {
            const { photoUrl, ...payload } = form;
            void photoUrl;
            const ok = await act({ op: editing.id ? "member-update" : "member-create", ...payload });
            if (ok) setEditing(null);
          }} />
        </Modal>
      ) : null}

      {viewed ? (
        <Modal title="সদস্যের বিস্তারিত" onClose={() => setViewing(null)} wide>
          <div className="flex items-center gap-4">
            <MemberAvatar member={viewed} size="h-16 w-16" text="text-xl" />
            <div><h3 className="text-xl font-bold text-gray-800">{viewed.full_name}</h3><Badge map={MEMBER_STATUS} value={viewed.status} /></div>
          </div>
          <dl className="mt-5 grid gap-3 text-sm sm:grid-cols-2">
            {[
              ["ক্রমিক নম্বর", bnNumber(viewed.serial_no)], ["পিতার নাম", viewed.father_name], ["মোবাইল", viewed.mobile], ["এলাকা", viewed.area],
              ["পদবি", viewed.designation || "—"], ["পাসওয়ার্ড তৈরি", viewed.has_password ? "হ্যাঁ" : "না"],
              ["যাচাই শুরু", formatDate(viewed.verification_started_at, true) || "—"], ["আবেদন জমা", formatDate(viewed.submitted_at, true) || "—"],
              ["কোড দিয়ে যাচাই", viewed.verified_with_code ? "হ্যাঁ" : "না"], ["সক্রিয় কোড আছে", viewed.activation_code_active ? `হ্যাঁ (${formatDate(viewed.activation_code_expires_at, true)} পর্যন্ত)` : "না"],
              ["ভুল চেষ্টা", bnNumber(viewed.failed_attempts)], ["অনুমোদন", viewed.approved_at ? `${formatDate(viewed.approved_at, true)} · ${viewed.approved_by}` : "—"],
              ["বাতিল", viewed.rejected_at ? `${formatDate(viewed.rejected_at, true)} · ${viewed.rejection_reason || "কারণ উল্লেখ নেই"}` : "—"],
              ["স্থগিত", viewed.suspended_at ? `${formatDate(viewed.suspended_at, true)} · ${viewed.suspended_by}` : "—"],
              ["সর্বশেষ লগইন", formatDate(viewed.last_login_at, true) || "—"], ["এন্ট্রি", `${formatDate(viewed.created_at, true)} · ${viewed.created_by || ""}`],
            ].map(([k, v]) => <div key={k} className="rounded-xl bg-gray-50 p-3"><dt className="text-xs text-gray-500">{k}</dt><dd className="font-semibold text-gray-800 break-words">{v}</dd></div>)}
          </dl>
          <div className="mt-5 rounded-xl border border-gray-100 p-4">
            <p className="text-sm font-bold text-gray-800">অতিরিক্ত অনুমতি</p>
            {data.permissionsCatalog.map((perm) => (
              <label key={perm} className="mt-2 flex items-center gap-2 text-sm text-gray-700">
                <input type="checkbox" className="checkbox checkbox-sm checkbox-primary" checked={viewed.permissions?.includes(perm)} disabled={busy}
                  onChange={(e) => act({ op: "member-set-permissions", id: viewed.id, permissions: e.target.checked ? [...(viewed.permissions || []), perm] : (viewed.permissions || []).filter((p) => p !== perm) })} />
                {PERMISSION_LABELS[perm] || perm}
              </label>
            ))}
            <p className="mt-2 text-xs text-gray-500">নির্বাহী সদস্যরা ডিফল্টভাবে কোনো আর্থিক লেনদেন, নতুন সদস্য তৈরি বা অন্যের তথ্য পরিবর্তন করতে পারেন না।</p>
          </div>
          <div className="mt-5"><MemberActions m={viewed} act={act} busy={busy} onEdit={() => { setViewing(null); setEditing(toForm(viewed)); }} onView={() => {}} /></div>
        </Modal>
      ) : null}
    </div>
  );
}

function Notices({ data, act, busy }) {
  const blank = { id: "", title: "", body: "", category: "notice", meetingAt: "", meetingPlace: "", pinned: false, published: true };
  const [form, setForm] = useState(blank);
  const toLocal = (iso) => (iso ? new Date(new Date(iso).getTime() + 6 * 3600000).toISOString().slice(0, 16) : "");
  return (
    <div className="grid gap-6 xl:grid-cols-[1fr_1fr]">
      <form className="space-y-3 rounded-2xl border border-gray-100 bg-gray-50 p-4" onSubmit={async (e) => {
        e.preventDefault();
        const payload = { op: "notice-save", ...form, meetingAt: form.meetingAt ? new Date(`${form.meetingAt}:00+06:00`).toISOString() : null };
        if (!payload.id) delete payload.id;
        if (await act(payload)) setForm(blank);
      }}>
        <h3 className="text-lg font-bold text-gray-800">{form.id ? "নোটিশ এডিট" : "নতুন নোটিশ"}</h3>
        <label className={labelClass}>ধরন
          <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className={inputClass}>
            {Object.entries(NOTICE_CATEGORY).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </label>
        <label className={labelClass}>শিরোনাম<input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} required className={inputClass} /></label>
        <label className={labelClass}>বিস্তারিত<textarea rows="5" value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} required className={inputClass} /></label>
        {form.category === "meeting" ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <label className={labelClass}>সভার সময় (বাংলাদেশ সময়)<input type="datetime-local" value={form.meetingAt} onChange={(e) => setForm({ ...form, meetingAt: e.target.value })} className={inputClass} /></label>
            <label className={labelClass}>স্থান<input value={form.meetingPlace} onChange={(e) => setForm({ ...form, meetingPlace: e.target.value })} className={inputClass} /></label>
          </div>
        ) : null}
        <div className="flex flex-wrap gap-4">
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.pinned} onChange={(e) => setForm({ ...form, pinned: e.target.checked })} className="checkbox checkbox-sm checkbox-primary" /> গুরুত্বপূর্ণ (উপরে থাকবে)</label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.published} onChange={(e) => setForm({ ...form, published: e.target.checked })} className="checkbox checkbox-sm checkbox-primary" /> সদস্যদের কাছে প্রকাশিত</label>
        </div>
        <div className="flex gap-2">
          {form.id ? <button type="button" onClick={() => setForm(blank)} className={secondaryButton}>বাতিল</button> : null}
          <button type="submit" disabled={busy} className={primaryButton}>সংরক্ষণ</button>
        </div>
      </form>
      <div className="space-y-3">
        {data.notices.length ? data.notices.map((n) => (
          <article key={n.id} className="rounded-2xl border border-gray-100 bg-white p-4 shadow-sm">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="rounded-full bg-primary px-2 py-0.5 font-semibold text-white">{NOTICE_CATEGORY[n.category]}</span>
              {n.pinned ? <span className="rounded-full bg-amber-100 px-2 py-0.5 font-semibold text-amber-800">গুরুত্বপূর্ণ</span> : null}
              {!n.published ? <span className="rounded-full bg-gray-200 px-2 py-0.5 font-semibold text-gray-700">খসড়া</span> : null}
              <span className="text-gray-500">{formatDate(n.created_at, true)}</span>
            </div>
            <h4 className="mt-2 font-bold text-gray-800">{n.title}</h4>
            <p className="mt-1 line-clamp-3 whitespace-pre-line text-sm text-gray-600">{n.body}</p>
            <div className="mt-3 flex gap-2">
              <button type="button" className={`${secondaryButton} px-3 py-1.5 text-xs`} onClick={() => setForm({ id: n.id, title: n.title, body: n.body, category: n.category, meetingAt: toLocal(n.meeting_at), meetingPlace: n.meeting_place || "", pinned: n.pinned, published: n.published })}><FiEdit2 aria-hidden="true" /> এডিট</button>
              <button type="button" disabled={busy} className={`${secondaryButton} px-3 py-1.5 text-xs text-rose-700`} onClick={() => act({ op: "notice-delete", id: n.id }, { confirm: "নোটিশটি মুছে ফেলবেন?" })}><FiTrash2 aria-hidden="true" /> মুছুন</button>
            </div>
          </article>
        )) : <EmptyState icon={FiBell} title="এখনও কোনো নোটিশ নেই" />}
      </div>
    </div>
  );
}

function ReviewControls({ statuses, onSave, busy, initialNote = "" }) {
  const [note, setNote] = useState(initialNote);
  return (
    <div className="mt-3 space-y-2 rounded-xl bg-gray-50 p-3">
      <textarea rows="2" value={note} onChange={(e) => setNote(e.target.value)} placeholder="মন্তব্য (ঐচ্ছিক)" className={`${inputClass} mt-0 text-sm`} aria-label="মন্তব্য" />
      <div className="flex flex-wrap gap-1.5">
        {statuses.map(([status, label]) => <button key={status} type="button" disabled={busy} onClick={() => onSave(status, note)} className={`${secondaryButton} px-3 py-1.5 text-xs`}>{label}</button>)}
      </div>
    </div>
  );
}

function Advice({ data, act, busy, membersById }) {
  const [form, setForm] = useState({ title: "", description: "", deadline: "" });
  const responsesFor = (id) => data.adviceResponses.filter((r) => r.request_id === id);
  const standalone = data.adviceResponses.filter((r) => !r.request_id);
  const renderResponse = (r) => (
    <li key={r.id} className="rounded-xl border border-gray-100 p-3">
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="font-bold text-gray-800">{membersById.get(r.member_id)?.full_name || "মুছে ফেলা সদস্য"}</span>
        <span className="text-gray-500">{ADVICE_KIND[r.kind]} · {formatDate(r.created_at, true)}</span>
        <Badge map={REVIEW_STATUS} value={r.status} />
      </div>
      {r.title ? <p className="mt-1 font-semibold text-gray-800">{r.title}</p> : null}
      <p className="mt-1 whitespace-pre-line text-sm text-gray-700">{r.body}</p>
      <ReviewControls busy={busy} initialNote={r.admin_note || ""} statuses={[["under_review", "পর্যালোচনায়"], ["accepted", "গ্রহণ"], ["implemented", "বাস্তবায়িত"], ["declined", "গৃহীত হয়নি"]]} onSave={(status, adminNote) => act({ op: "advice-review", id: r.id, status, adminNote })} />
    </li>
  );
  return (
    <div className="space-y-6">
      <form className="space-y-3 rounded-2xl border border-gray-100 bg-gray-50 p-4" onSubmit={async (e) => { e.preventDefault(); if (await act({ op: "advice-create", ...form, deadline: form.deadline || null })) setForm({ title: "", description: "", deadline: "" }); }}>
        <h3 className="text-lg font-bold text-gray-800">সদস্যদের কাছে পরামর্শ চান</h3>
        <div className="grid gap-3 sm:grid-cols-[1fr_200px]">
          <label className={labelClass}>বিষয়<input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} required className={inputClass} /></label>
          <label className={labelClass}>শেষ তারিখ<input type="date" value={form.deadline} onChange={(e) => setForm({ ...form, deadline: e.target.value })} className={inputClass} /></label>
        </div>
        <label className={labelClass}>বিস্তারিত<textarea rows="3" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} required className={inputClass} /></label>
        <button type="submit" disabled={busy} className={primaryButton}>প্রকাশ করুন</button>
      </form>
      {data.adviceRequests.map((r) => (
        <article key={r.id} className="rounded-2xl border border-gray-100 bg-white p-4 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2"><h4 className="font-bold text-gray-800">{r.title}</h4><Badge map={REVIEW_STATUS} value={r.status} /></div>
            <button type="button" disabled={busy} className={`${secondaryButton} px-3 py-1.5 text-xs`} onClick={() => act({ op: "advice-status", id: r.id, status: r.status === "open" ? "closed" : "open" })}>{r.status === "open" ? "মতামত গ্রহণ বন্ধ" : "আবার চালু"}</button>
          </div>
          <p className="mt-1 whitespace-pre-line text-sm text-gray-600">{r.description}</p>
          <ul className="mt-3 space-y-2">{responsesFor(r.id).map(renderResponse)}</ul>
          {!responsesFor(r.id).length ? <p className="mt-2 text-xs text-gray-500">এখনও কোনো মতামত আসেনি।</p> : null}
        </article>
      ))}
      <section>
        <h3 className="text-lg font-bold text-gray-800">সদস্যদের নিজস্ব প্রস্তাব ও মতামত</h3>
        {standalone.length ? <ul className="mt-3 space-y-2">{standalone.map(renderResponse)}</ul> : <p className="mt-2 text-sm text-gray-500">কোনো প্রস্তাব নেই।</p>}
      </section>
    </div>
  );
}

function Tasks({ data, act, busy, membersById }) {
  const approved = data.members.filter((m) => m.status === "approved");
  const [form, setForm] = useState({ title: "", description: "", priority: "normal", dueDate: "", memberIds: [] });
  const [notes, setNotes] = useState({});
  const toggle = (id) => setForm((f) => ({ ...f, memberIds: f.memberIds.includes(id) ? f.memberIds.filter((x) => x !== id) : [...f.memberIds, id] }));
  return (
    <div className="space-y-6">
      <form className="space-y-3 rounded-2xl border border-gray-100 bg-gray-50 p-4" onSubmit={async (e) => { e.preventDefault(); if (await act({ op: "task-create", ...form, dueDate: form.dueDate || null })) setForm({ title: "", description: "", priority: "normal", dueDate: "", memberIds: [] }); }}>
        <h3 className="text-lg font-bold text-gray-800">নতুন কাজ দিন</h3>
        <label className={labelClass}>কাজের শিরোনাম<input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} required className={inputClass} /></label>
        <label className={labelClass}>বিবরণ<textarea rows="3" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className={inputClass} /></label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className={labelClass}>অগ্রাধিকার<select value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })} className={inputClass}>{Object.entries(PRIORITY).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
          <label className={labelClass}>শেষ তারিখ<input type="date" value={form.dueDate} onChange={(e) => setForm({ ...form, dueDate: e.target.value })} className={inputClass} /></label>
        </div>
        <fieldset>
          <legend className={labelClass}>যাঁদের কাজ দেবেন (শুধু অনুমোদিত সদস্য)</legend>
          {approved.length ? (
            <div className="mt-2 flex flex-wrap gap-2">
              <button type="button" onClick={() => setForm({ ...form, memberIds: form.memberIds.length === approved.length ? [] : approved.map((m) => m.id) })} className="rounded-full bg-gray-800 px-3 py-1 text-xs font-semibold text-white">{form.memberIds.length === approved.length ? "সব বাদ" : "সবাই"}</button>
              {approved.map((m) => (
                <label key={m.id} className={`cursor-pointer rounded-full px-3 py-1 text-xs font-semibold ring-1 ring-inset ${form.memberIds.includes(m.id) ? "bg-primary text-white ring-primary" : "bg-white text-gray-700 ring-gray-200"}`}>
                  <input type="checkbox" className="sr-only" checked={form.memberIds.includes(m.id)} onChange={() => toggle(m.id)} />{m.full_name}
                </label>
              ))}
            </div>
          ) : <p className="mt-1 text-sm text-gray-500">এখনও কোনো অনুমোদিত সদস্য নেই।</p>}
        </fieldset>
        <button type="submit" disabled={busy || !form.memberIds.length} className={primaryButton}>কাজ নির্ধারণ</button>
      </form>

      {data.tasks.length ? data.tasks.map((t) => {
        const assignments = data.assignments.filter((a) => a.task_id === t.id);
        return (
          <article key={t.id} className="rounded-2xl border border-gray-100 bg-white p-4 shadow-sm">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h4 className="font-bold text-gray-800">{t.title}</h4>
                <p className="text-xs text-gray-500">অগ্রাধিকার: {PRIORITY[t.priority]}{t.due_date ? ` · শেষ তারিখ: ${formatDate(t.due_date)}` : ""} · {formatDate(t.created_at)}</p>
              </div>
              <button type="button" disabled={busy} className={`${secondaryButton} px-3 py-1.5 text-xs text-rose-700`} onClick={() => act({ op: "task-delete", id: t.id }, { confirm: "কাজটি ও এর সব অগ্রগতি মুছে ফেলবেন?" })}><FiTrash2 aria-hidden="true" /> মুছুন</button>
            </div>
            {t.description ? <p className="mt-1 whitespace-pre-line text-sm text-gray-600">{t.description}</p> : null}
            <ul className="mt-3 space-y-3">
              {assignments.map((a) => {
                const updates = data.taskUpdates.filter((u) => u.assignment_id === a.id);
                return (
                  <li key={a.id} className="rounded-xl border border-gray-100 p-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-gray-800">{membersById.get(a.member_id)?.full_name || "সদস্য"}</span>
                      <Badge map={TASK_STATUS} value={a.status} />
                      <span className="text-xs text-gray-500">{bnNumber(a.progress)}%</span>
                    </div>
                    <div className="mt-2 h-1.5 rounded-full bg-gray-100"><div className="h-1.5 rounded-full bg-primary" style={{ width: `${a.progress}%` }} /></div>
                    {updates.length ? (
                      <details className="mt-2">
                        <summary className="cursor-pointer text-xs font-semibold text-primary">অগ্রগতি ও প্রমাণ ({bnNumber(updates.length)})</summary>
                        <ol className="mt-2 space-y-2 border-l-2 border-gray-100 pl-3">
                          {updates.map((u) => (
                            <li key={u.id} className="text-sm">
                              <p className="text-xs text-gray-500">{u.author_type === "admin" ? "অ্যাডমিন" : u.author_label} · {formatDate(u.created_at, true)}{u.progress != null ? ` · ${bnNumber(u.progress)}%` : ""}</p>
                              {u.note ? <p className="whitespace-pre-line text-gray-700">{u.note}</p> : null}
                              <Attachments files={u.attachments} />
                            </li>
                          ))}
                        </ol>
                      </details>
                    ) : null}
                    <div className="mt-2 flex flex-col gap-2 sm:flex-row">
                      <input value={notes[a.id] || ""} onChange={(e) => setNotes({ ...notes, [a.id]: e.target.value })} placeholder="মন্তব্য / ফেরতের কারণ" className={`${inputClass} mt-0 text-sm`} aria-label="মন্তব্য" />
                      <div className="flex shrink-0 gap-1.5">
                        {a.status === "submitted" ? <button type="button" disabled={busy} className={`${secondaryButton} px-3 py-1.5 text-xs text-emerald-700`} onClick={() => act({ op: "task-review", assignmentId: a.id, decision: "complete", note: notes[a.id] || "" }, { after: () => setNotes({ ...notes, [a.id]: "" }) })}>সম্পন্ন অনুমোদন</button> : null}
                        {a.status !== "completed" ? <button type="button" disabled={busy} className={`${secondaryButton} px-3 py-1.5 text-xs text-rose-700`} onClick={() => act({ op: "task-review", assignmentId: a.id, decision: "return", note: notes[a.id] || "" }, { after: () => setNotes({ ...notes, [a.id]: "" }) })}>ফেরত</button> : null}
                        <button type="button" disabled={busy} className={`${secondaryButton} px-3 py-1.5 text-xs`} onClick={() => act({ op: "task-review", assignmentId: a.id, decision: "comment", note: notes[a.id] || "" }, { after: () => setNotes({ ...notes, [a.id]: "" }) })}>মন্তব্য</button>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          </article>
        );
      }) : <EmptyState icon={FiCheckSquare} title="এখনও কোনো কাজ দেওয়া হয়নি" />}
    </div>
  );
}

function Reports({ data, act, busy, membersById }) {
  return data.reports.length ? (
    <div className="space-y-3">
      {data.reports.map((r) => (
        <article key={r.id} className="rounded-2xl border border-gray-100 bg-white p-4 shadow-sm">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-bold text-gray-800">{membersById.get(r.member_id)?.full_name || "মুছে ফেলা সদস্য"}</span>
            <span className="text-gray-500">{formatDate(r.created_at, true)}{r.activity_date ? ` · কার্যক্রম: ${formatDate(r.activity_date)}` : ""}</span>
            <Badge map={REVIEW_STATUS} value={r.status} />
          </div>
          <h4 className="mt-1 font-bold text-gray-800">{r.title}</h4>
          <p className="mt-1 whitespace-pre-line text-sm text-gray-700">{r.body}</p>
          <Attachments files={r.attachments} />
          <ReviewControls busy={busy} initialNote={r.admin_note || ""} statuses={[["reviewed", "দেখা হয়েছে"], ["accepted", "গ্রহণ"], ["needs_changes", "সংশোধন প্রয়োজন"]]} onSave={(status, adminNote) => act({ op: "report-review", id: r.id, status, adminNote })} />
        </article>
      ))}
    </div>
  ) : <EmptyState icon={FiFileText} title="এখনও কোনো রিপোর্ট জমা হয়নি" />;
}

function Messages({ data, act, busy, membersById }) {
  const approved = data.members.filter((m) => m.status === "approved");
  const threads = useMemo(() => {
    const map = new Map();
    for (const msg of data.messages) map.set(msg.member_id, [...(map.get(msg.member_id) || []), msg]);
    return map;
  }, [data.messages]);
  const [selected, setSelected] = useState("");
  const [form, setForm] = useState({ subject: "", body: "", important: false });
  const thread = selected && selected !== "all-approved" ? threads.get(selected) || [] : [];
  const unreadFor = (id) => (threads.get(id) || []).filter((m) => m.sender_type === "member" && !m.read_at).length;

  useEffect(() => {
    if (selected && selected !== "all-approved" && unreadFor(selected) > 0) act({ op: "message-mark-read", memberId: selected });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected]);

  const people = data.members.filter((m) => threads.has(m.id) || m.status === "approved");
  return (
    <div className="grid gap-4 lg:grid-cols-[260px_1fr]">
      <div className="space-y-1.5">
        <button type="button" onClick={() => setSelected("all-approved")} className={`w-full rounded-xl px-3 py-2.5 text-left text-sm font-semibold ${selected === "all-approved" ? "bg-primary text-white" : "bg-gray-100 text-gray-700"}`}>সব অনুমোদিত সদস্যকে নোটিশ বার্তা ({bnNumber(approved.length)})</button>
        {people.map((m) => (
          <button key={m.id} type="button" onClick={() => setSelected(m.id)} className={`flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-left text-sm ${selected === m.id ? "bg-primary text-white" : "bg-white text-gray-700 ring-1 ring-gray-100 hover:bg-gray-50"}`}>
            <span className="truncate font-semibold">{m.full_name}</span>
            {unreadFor(m.id) ? <span className="rounded-full bg-rose-500 px-1.5 text-xs text-white">{bnNumber(unreadFor(m.id))}</span> : null}
          </button>
        ))}
        {!people.length ? <p className="text-sm text-gray-500">অনুমোদিত সদস্য নেই।</p> : null}
      </div>
      <div className="rounded-2xl border border-gray-100 bg-white p-4">
        {!selected ? <p className="py-10 text-center text-sm text-gray-500">বাম দিক থেকে একজন সদস্য নির্বাচন করুন।</p> : (
          <>
            <h3 className="font-bold text-gray-800">{selected === "all-approved" ? "সব অনুমোদিত সদস্যের কাছে অভ্যন্তরীণ বার্তা" : membersById.get(selected)?.full_name}</h3>
            {selected !== "all-approved" ? (
              <div className="mt-3 max-h-96 space-y-2 overflow-y-auto">
                {thread.length ? thread.map((m) => (
                  <div key={m.id} className={`flex ${m.sender_type === "admin" ? "justify-end" : "justify-start"}`}>
                    <div className={`max-w-[85%] rounded-2xl px-3 py-2 text-sm ${m.sender_type === "admin" ? "bg-primary text-white" : "bg-gray-100 text-gray-800"} ${m.important ? "ring-2 ring-amber-400" : ""}`}>
                      <p className="text-[11px] opacity-80">{m.sender_type === "admin" ? "অ্যাডমিন" : "সদস্য"} · {formatDate(m.created_at, true)}{m.read_at && m.sender_type === "admin" ? " · পড়েছেন" : ""}</p>
                      {m.subject ? <p className="font-semibold">{m.subject}</p> : null}
                      <p className="whitespace-pre-line">{m.body}</p>
                    </div>
                  </div>
                )) : <p className="py-4 text-center text-sm text-gray-500">এখনও কোনো বার্তা নেই।</p>}
              </div>
            ) : null}
            <form className="mt-4 space-y-2 border-t border-gray-100 pt-3" onSubmit={async (e) => { e.preventDefault(); if (await act({ op: "message-send", memberId: selected, ...form })) setForm({ subject: "", body: "", important: false }); }}>
              <input value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} placeholder="বিষয় (ঐচ্ছিক)" className={`${inputClass} mt-0`} aria-label="বিষয়" />
              <textarea rows="3" value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} required placeholder="বার্তা" className={inputClass} aria-label="বার্তা" />
              <div className="flex items-center justify-between">
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.important} onChange={(e) => setForm({ ...form, important: e.target.checked })} className="checkbox checkbox-sm checkbox-primary" /> গুরুত্বপূর্ণ</label>
                <button type="submit" disabled={busy} className={primaryButton}>পাঠান</button>
              </div>
            </form>
          </>
        )}
      </div>
    </div>
  );
}

function Finance({ data, act, busy, adminEmail }) {
  const [form, setForm] = useState({ title: "", amount: "", purpose: "", requiredApprovals: 2 });
  const me = String(adminEmail || "").toLowerCase();
  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
        প্রতিটি আর্থিক প্রস্তাব কার্যকর হতে কমপক্ষে দুইজন ভিন্ন অ্যাডমিনের অনুমোদন লাগে। প্রস্তাবকারী নিজের প্রস্তাব অনুমোদন করতে পারেন না, এবং কোনো সিদ্ধান্ত পরে পরিবর্তন বা মুছে ফেলা যায় না।
      </div>
      <form className="space-y-3 rounded-2xl border border-gray-100 bg-gray-50 p-4" onSubmit={async (e) => { e.preventDefault(); if (await act({ op: "finance-create", ...form, amount: Number(form.amount), requiredApprovals: Number(form.requiredApprovals) })) setForm({ title: "", amount: "", purpose: "", requiredApprovals: 2 }); }}>
        <h3 className="text-lg font-bold text-gray-800">নতুন আর্থিক প্রস্তাব</h3>
        <div className="grid gap-3 sm:grid-cols-[1fr_160px_160px]">
          <label className={labelClass}>শিরোনাম<input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} required className={inputClass} /></label>
          <label className={labelClass}>পরিমাণ (৳)<input type="number" min="1" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} required className={inputClass} /></label>
          <label className={labelClass}>প্রয়োজনীয় অনুমোদন<input type="number" min="2" max="10" value={form.requiredApprovals} onChange={(e) => setForm({ ...form, requiredApprovals: e.target.value })} className={inputClass} /></label>
        </div>
        <label className={labelClass}>উদ্দেশ্য<textarea rows="2" value={form.purpose} onChange={(e) => setForm({ ...form, purpose: e.target.value })} className={inputClass} /></label>
        <button type="submit" disabled={busy} className={primaryButton}>প্রস্তাব তৈরি</button>
      </form>
      {data.financialRequests.length ? data.financialRequests.map((r) => {
        const approvals = data.financialApprovals.filter((a) => a.request_id === r.id);
        const approveCount = approvals.filter((a) => a.decision === "approve").length;
        const mine = approvals.some((a) => a.approver === me);
        const own = r.requested_by.toLowerCase() === me;
        return (
          <article key={r.id} className="rounded-2xl border border-gray-100 bg-white p-4 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="font-bold text-gray-800">{r.title} · ৳{bnNumber(r.amount)}</h4>
                <p className="text-xs text-gray-500">প্রস্তাবক: {r.requested_by_label} ({r.requested_by_type === "member" ? "নির্বাহী সদস্য" : "অ্যাডমিন"}) · {formatDate(r.created_at, true)}</p>
              </div>
              <Badge map={REVIEW_STATUS} value={r.status} />
            </div>
            {r.purpose ? <p className="mt-1 whitespace-pre-line text-sm text-gray-600">{r.purpose}</p> : null}
            <p className="mt-2 text-sm font-semibold text-gray-700">অনুমোদন: {bnNumber(approveCount)} / {bnNumber(r.required_approvals)}</p>
            {approvals.length ? (
              <ul className="mt-1 text-xs text-gray-600">
                {approvals.map((a) => <li key={a.id}>{a.decision === "approve" ? "অনুমোদন" : "বাতিল"} — {a.approver} · {formatDate(a.created_at, true)}{a.note ? ` · ${a.note}` : ""}</li>)}
              </ul>
            ) : null}
            {r.status === "pending" && !mine && !own ? (
              <div className="mt-3 flex gap-2">
                <button type="button" disabled={busy} className={`${secondaryButton} px-3 py-1.5 text-xs text-emerald-700`} onClick={() => act({ op: "finance-decide", id: r.id, decision: "approve", note: window.prompt("মন্তব্য (ঐচ্ছিক):") || "" })}>অনুমোদন দিন</button>
                <button type="button" disabled={busy} className={`${secondaryButton} px-3 py-1.5 text-xs text-rose-700`} onClick={() => { const note = window.prompt("বাতিলের কারণ:"); if (note !== null) act({ op: "finance-decide", id: r.id, decision: "reject", note }); }}>বাতিল করুন</button>
              </div>
            ) : null}
            {r.status === "pending" && own ? <p className="mt-2 text-xs text-gray-500">আপনার তৈরি প্রস্তাব; অন্য অ্যাডমিনদের অনুমোদন প্রয়োজন।</p> : null}
            {r.status === "pending" && mine ? <p className="mt-2 text-xs text-gray-500">আপনি সিদ্ধান্ত দিয়েছেন; অন্যদের অপেক্ষায়।</p> : null}
          </article>
        );
      }) : <EmptyState icon={FiDollarSign} title="এখনও কোনো আর্থিক প্রস্তাব নেই" />}
    </div>
  );
}

const ACTION_LABELS = {
  "member.created": "সদস্য যুক্ত", "member.updated": "সদস্যের তথ্য পরিবর্তন", "member.deleted": "সদস্য মুছে ফেলা", "member.approved": "আবেদন অনুমোদন",
  "member.rejected": "আবেদন বাতিল", "member.reopened": "আবেদন পুনরায় খোলা", "member.suspended": "অ্যাকাউন্ট স্থগিত", "member.reinstated": "অ্যাকাউন্ট পুনরায় চালু",
  "member.password_reset": "পাসওয়ার্ড রিসেট", "member.password_reset_completed": "রিসেটের পর নতুন পাসওয়ার্ড", "member.password_changed": "পাসওয়ার্ড পরিবর্তন",
  "member.activation_code_issued": "অ্যাক্টিভেশন কোড তৈরি", "member.login": "লগইন", "member.login_enabled": "লগইন অনুমতি চালু", "member.login_disabled": "লগইন অনুমতি বন্ধ",
  "member.unlocked": "লক খোলা", "member.permissions_changed": "অনুমতি পরিবর্তন", "member.mobile_matched": "মোবাইল নম্বর মিলেছে", "member.mobile_not_found": "অজানা মোবাইল নম্বর",
  "member.identity_verified": "পরিচয় যাচাই সফল", "member.verification_failed": "পরিচয় যাচাই ব্যর্থ", "member.setup_submitted": "পাসওয়ার্ড তৈরি ও আবেদন জমা",
  "notice.created": "নোটিশ প্রকাশ", "notice.updated": "নোটিশ পরিবর্তন", "notice.deleted": "নোটিশ মুছে ফেলা",
  "advice.request_created": "পরামর্শ আহ্বান", "advice.request_open": "পরামর্শ গ্রহণ চালু", "advice.request_closed": "পরামর্শ গ্রহণ বন্ধ", "advice.response_reviewed": "মতামত পর্যালোচনা",
  "advice.advice_submitted": "পরামর্শ জমা", "advice.opinion_submitted": "মতামত জমা", "advice.proposal_submitted": "প্রস্তাব জমা",
  "task.created": "কাজ নির্ধারণ", "task.deleted": "কাজ মুছে ফেলা", "task.accepted": "কাজ গ্রহণ", "task.progress_updated": "অগ্রগতি জানানো", "task.completion_submitted": "সম্পন্নের রিপোর্ট",
  "task.review_complete": "কাজ সম্পন্ন অনুমোদন", "task.review_return": "কাজ ফেরত", "task.review_comment": "কাজে মন্তব্য",
  "report.submitted": "রিপোর্ট জমা", "report.reviewed": "রিপোর্ট পর্যালোচনা", "message.sent_to_admin": "অ্যাডমিনকে বার্তা", "message.sent_to_members": "সদস্যদের বার্তা",
  "finance.request_created": "আর্থিক প্রস্তাব", "finance.approve": "আর্থিক অনুমোদন", "finance.reject": "আর্থিক প্রস্তাব বাতিল", "config.updated": "সেটিংস পরিবর্তন",
};

function Audit({ data }) {
  const [q, setQ] = useState("");
  const rows = data.auditLog.filter((r) => !q.trim() || JSON.stringify(r).toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <div>
      <p className="rounded-xl bg-gray-50 px-4 py-3 text-sm text-gray-600">অডিট লগ শুধু যুক্ত হয়; ডাটাবেজ স্তরে এটি পরিবর্তন বা মুছে ফেলা নিষিদ্ধ। সর্বশেষ ৩০০টি ঘটনা দেখানো হচ্ছে।</p>
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="খুঁজুন" className={inputClass} aria-label="অডিট লগ খুঁজুন" />
      <div className="mt-3 overflow-x-auto rounded-xl border border-gray-100">
        <table className="min-w-full text-left text-sm">
          <thead className="bg-gray-50 text-xs text-gray-500"><tr><th className="px-3 py-2">সময়</th><th className="px-3 py-2">কে</th><th className="px-3 py-2">কাজ</th><th className="px-3 py-2">বিস্তারিত</th></tr></thead>
          <tbody className="divide-y divide-gray-100">
            {rows.map((r) => (
              <tr key={r.id} className="align-top">
                <td className="whitespace-nowrap px-3 py-2 text-xs text-gray-500">{formatDate(r.created_at, true)}</td>
                <td className="px-3 py-2"><span className="text-xs font-semibold text-gray-700">{r.actor_label || r.actor_type}</span><br /><span className="text-[11px] text-gray-400">{r.actor_type}</span></td>
                <td className="px-3 py-2 font-semibold text-gray-800">{ACTION_LABELS[r.action] || r.action}</td>
                <td className="max-w-xs break-words px-3 py-2 font-mono text-[11px] text-gray-500">{Object.keys(r.details || {}).length ? JSON.stringify(r.details) : ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length ? <p className="p-4 text-center text-sm text-gray-500">কোনো রেকর্ড নেই।</p> : null}
      </div>
    </div>
  );
}

function Settings({ data, act, busy }) {
  const [requireCode, setRequireCode] = useState(Boolean(data.config?.requireActivationCode));
  return (
    <div className="max-w-2xl space-y-4">
      <label className="flex items-start gap-3 rounded-2xl border border-gray-100 bg-white p-4">
        <input type="checkbox" checked={requireCode} onChange={(e) => setRequireCode(e.target.checked)} className="checkbox checkbox-primary mt-0.5" />
        <span>
          <span className="font-bold text-gray-800">প্রথমবার যাচাইয়ে অ্যাক্টিভেশন কোড বাধ্যতামূলক</span>
          <span className="mt-1 block text-sm text-gray-600">চালু থাকলে অ্যাডমিনের দেওয়া একবার ব্যবহারযোগ্য কোড ছাড়া কেউ পাসওয়ার্ড তৈরি করতে পারবেন না। বন্ধ থাকলে কোড ছাড়াও আবেদন করা যাবে, তবে অ্যাডমিনকে সরাসরি পরিচয় নিশ্চিত করে অনুমোদন দিতে হবে। দুই ক্ষেত্রেই অ্যাডমিন অনুমোদন লাগবে।</span>
        </span>
      </label>
      <button type="button" disabled={busy} onClick={() => act({ op: "config-save", requireActivationCode: requireCode })} className={primaryButton}>সংরক্ষণ</button>
      <div className="rounded-2xl bg-gray-50 p-4 text-sm text-gray-600">
        <p className="font-bold text-gray-800">নিরাপত্তা সংক্ষেপ</p>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          <li>পাসওয়ার্ড scrypt দিয়ে hash করে সংরক্ষিত; কোড শুধু hash আকারে থাকে।</li>
          <li>পরিচয় যাচাইয়ে ৫ বার ভুল হলে ৩০ মিনিট লক; লগইনে রেট লিমিট।</li>
          <li>সব তথ্য শুধু সার্ভার API দিয়ে পড়া-লেখা হয়; ব্রাউজার থেকে সরাসরি ডাটাবেজে প্রবেশ বন্ধ (RLS)।</li>
          <li>কোনো SMS বা পেইড সেবা ব্যবহার হয় না।</li>
        </ul>
      </div>
    </div>
  );
}
