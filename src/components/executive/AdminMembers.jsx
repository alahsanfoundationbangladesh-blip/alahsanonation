/* eslint-disable react/prop-types */
/* eslint-disable react-refresh/only-export-components */
import { useMemo, useState } from "react";
import toast from "react-hot-toast";
import {
  FiActivity, FiCopy, FiEdit2, FiEye, FiKey, FiLock, FiPauseCircle, FiPlayCircle, FiPrinter, FiTrash2, FiUnlock, FiUserPlus, FiUsers,
} from "react-icons/fi";
import { executiveApi, fileToPhoto } from "../../utils/executiveApi";
import { Badge, EmptyState, MEMBER_STATUS, MemberAvatar, Modal, bnNumber, formatDate, inputClass, isNewMember, labelClass, primaryButton, secondaryButton } from "./ui";

export const MEMBER_CATEGORIES = [
  ["all", "সকল নির্বাহী সদস্য", () => true],
  ["active", "সক্রিয় সদস্য", (m) => m.status === "active"],
  ["inactive", "নিষ্ক্রিয় সদস্য", (m) => m.status === "inactive"],
  ["new", "নতুন সদস্য", isNewMember],
  ["suspended", "স্থগিত সদস্য", (m) => m.status === "suspended"],
];

const PERMISSION_LABELS = { finance_propose: "আর্থিক প্রস্তাব জমা দিতে পারবেন (অনুমোদন নয়)" };

const emptyMember = {
  serialNo: "", username: "", fullName: "", fatherName: "", mobile: "", area: "", address: "", designation: "", committee: "", termLabel: "",
  fullNameEn: "", fatherNameEn: "", designationEn: "", areaEn: "", showInDirectory: true, status: "active", photo: undefined,
};

const toForm = (m) => ({
  id: m.id, serialNo: String(m.serial_no), username: m.username || "", fullName: m.full_name, fatherName: m.father_name, mobile: m.mobile, area: m.area,
  address: m.address || "", designation: m.designation || "", committee: m.committee || "", termLabel: m.term_label || "",
  fullNameEn: m.full_name_en || "", fatherNameEn: m.father_name_en || "", designationEn: m.designation_en || "", areaEn: m.area_en || "",
  showInDirectory: m.show_in_directory, photoUrl: m.photo_url, photo: undefined,
});

function suggestUsername(fullNameEn, serial) {
  const base = String(fullNameEn || "").toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, ".").replace(/^\.+|\.+$/g, "").split(".").slice(-2).join(".");
  return base.length >= 3 ? `${base}${serial ? `.${serial}` : ""}`.slice(0, 32) : (serial ? `member${serial}` : "");
}

function Field({ label, children, hint }) {
  return <label className={labelClass}>{label}{children}{hint ? <span className="mt-1 block text-xs font-normal text-gray-500">{hint}</span> : null}</label>;
}

function MemberForm({ initial, onSubmit, onCancel, busy, designations, committees }) {
  const [form, setForm] = useState(initial);
  const [preview, setPreview] = useState(initial.photoUrl || "");
  const set = (key) => (e) => setForm({ ...form, [key]: e.target.type === "checkbox" ? e.target.checked : e.target.value });
  const isNew = !initial.id;
  return (
    <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); onSubmit(form); }}>
      <div className="flex items-center gap-4">
        {preview ? <img src={preview} alt="" className="h-20 w-20 rounded-2xl object-cover ring-2 ring-gray-100" /> : <div className="flex h-20 w-20 items-center justify-center rounded-2xl bg-gray-100 text-xs text-gray-400">ছবি নেই</div>}
        <div className="flex flex-wrap gap-2">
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

      <fieldset className="grid gap-4 sm:grid-cols-[110px_1fr]">
        <legend className="mb-2 text-sm font-bold text-gray-800">মূল তথ্য</legend>
        <Field label="ক্রমিক *"><input value={form.serialNo} onChange={set("serialNo")} required inputMode="numeric" className={inputClass} /></Field>
        <Field label="সদস্যের পূর্ণ নাম *"><input value={form.fullName} onChange={set("fullName")} required className={inputClass} /></Field>
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="পিতার নাম *"><input value={form.fatherName} onChange={set("fatherName")} required className={inputClass} /></Field>
        <Field label="মোবাইল নম্বর *" hint="পাবলিক পাতায় কখনো দেখানো হয় না।"><input value={form.mobile} onChange={set("mobile")} required inputMode="tel" placeholder="01XXXXXXXXX" className={inputClass} /></Field>
        <Field label="এলাকার নাম *"><input value={form.area} onChange={set("area")} required className={inputClass} /></Field>
        <Field label="পদবি">
          <input value={form.designation} onChange={set("designation")} list="exec-designations" className={inputClass} />
          <datalist id="exec-designations">{designations.map((d) => <option key={d} value={d} />)}</datalist>
        </Field>
      </div>
      <Field label="পূর্ণ ঠিকানা"><input value={form.address} onChange={set("address")} placeholder="গ্রাম/মহল্লা, ডাকঘর, উপজেলা, জেলা" className={inputClass} /></Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="কমিটি">
          <input value={form.committee} onChange={set("committee")} list="exec-committees" placeholder="যেমন কেন্দ্রীয় কমিটি" className={inputClass} />
          <datalist id="exec-committees">{committees.map((d) => <option key={d} value={d} />)}</datalist>
        </Field>
        <Field label="মেয়াদ"><input value={form.termLabel} onChange={set("termLabel")} placeholder="যেমন ২০২৬–২০২৭" className={inputClass} /></Field>
      </div>

      <details className="rounded-2xl border border-gray-100 p-4" open={Boolean(form.fullNameEn)}>
        <summary className="cursor-pointer text-sm font-bold text-gray-800">ইংরেজি তথ্য (ইংরেজি PDF-এর জন্য)</summary>
        <div className="mt-3 grid gap-4 sm:grid-cols-2">
          <Field label="Full name"><input value={form.fullNameEn} onChange={set("fullNameEn")} className={inputClass} /></Field>
          <Field label="Father's name"><input value={form.fatherNameEn} onChange={set("fatherNameEn")} className={inputClass} /></Field>
          <Field label="Designation"><input value={form.designationEn} onChange={set("designationEn")} className={inputClass} /></Field>
          <Field label="Area / address"><input value={form.areaEn} onChange={set("areaEn")} className={inputClass} /></Field>
        </div>
      </details>

      <fieldset className="rounded-2xl bg-gray-50 p-4">
        <legend className="px-1 text-sm font-bold text-gray-800">লগইন</legend>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Username *" hint="ইংরেজি ছোট হাতের অক্ষর, সংখ্যা, . - _ (৩–৩২ অক্ষর)">
            <div className="flex gap-2">
              <input value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value.toLowerCase().replace(/\s+/g, "") })} required autoCapitalize="none" spellCheck="false" pattern="[a-z0-9][a-z0-9._\-]{2,31}" className={inputClass} />
              {isNew ? <button type="button" className={`${secondaryButton} mt-1.5 shrink-0 px-3 text-xs`} onClick={() => setForm({ ...form, username: suggestUsername(form.fullNameEn, form.serialNo) })}>প্রস্তাব</button> : null}
            </div>
          </Field>
          {isNew ? (
            <Field label="শুরুর অবস্থা">
              <select value={form.status} onChange={set("status")} className={inputClass}>
                <option value="active">সক্রিয় — এখনই লগইন করতে পারবেন</option>
                <option value="inactive">নিষ্ক্রিয় — পরে চালু করব</option>
              </select>
            </Field>
          ) : null}
        </div>
        {isNew ? <p className="mt-3 text-xs text-gray-600">সংরক্ষণ করলে একটি অস্থায়ী পাসওয়ার্ড তৈরি হবে (৭ দিন মেয়াদ)। সেটি শুধু একবার দেখানো হবে।</p> : null}
        <label className="mt-3 flex items-center gap-2 text-sm text-gray-700"><input type="checkbox" checked={form.showInDirectory} onChange={set("showInDirectory")} className="checkbox checkbox-sm checkbox-primary" /> পাবলিক “নির্বাহী সদস্য” পাতায় দেখাবে</label>
      </fieldset>

      <div className="sticky bottom-0 -mx-5 flex justify-end gap-2 border-t border-gray-100 bg-white px-5 py-3">
        <button type="button" onClick={onCancel} className={secondaryButton}>বাতিল</button>
        <button type="submit" disabled={busy} className={primaryButton}>{busy ? "সংরক্ষণ হচ্ছে…" : isNew ? "সদস্য তৈরি করুন" : "সংরক্ষণ করুন"}</button>
      </div>
    </form>
  );
}

export function CredentialsModal({ info, siteName, onClose }) {
  const text = `${siteName}\nনির্বাহী সদস্য লগইন\nনাম: ${info.name}\nUsername: ${info.username}\nঅস্থায়ী পাসওয়ার্ড: ${info.password}\nলগইন: ${window.location.origin}/executive-members/login\nপ্রথম লগইনের পর নিজের নতুন পাসওয়ার্ড তৈরি করতে হবে। মেয়াদ: ${formatDate(info.expiresAt, true)} পর্যন্ত।`;
  const print = () => {
    const w = window.open("", "_blank", "width=480,height=640");
    if (!w) return toast.error("পপ-আপ বন্ধ আছে। ব্রাউজারে পপ-আপ চালু করুন।");
    w.document.write(`<!doctype html><meta charset="utf-8"><title>লগইন তথ্য</title><body style="font-family:'Noto Sans Bengali',sans-serif;padding:32px;white-space:pre-line;font-size:16px;line-height:1.8">${text.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]))}</body>`);
    w.document.close();
    w.focus();
    w.print();
    return undefined;
  };
  return (
    <Modal title="সদস্যের লগইন তথ্য" onClose={onClose}>
      <p className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900">এই পাসওয়ার্ড শুধু এখনই দেখা যাবে; ডাটাবেজে শুধু hash রাখা হয়। সদস্যকে সরাসরি বা নিরাপদভাবে দিন।</p>
      <dl className="mt-4 space-y-3">
        {[["নাম", info.name], ["Username", info.username], ["অস্থায়ী পাসওয়ার্ড", info.password]].map(([k, v]) => (
          <div key={k} className="flex items-center justify-between gap-3 rounded-2xl border border-gray-200 px-4 py-3">
            <div className="min-w-0"><dt className="text-xs text-gray-500">{k}</dt><dd className={`break-all font-bold text-gray-800 ${k !== "নাম" ? "font-mono text-lg tracking-wide" : ""}`}>{v}</dd></div>
            {k !== "নাম" ? <button type="button" className="rounded-lg p-2 text-gray-500 hover:bg-gray-100" aria-label={`${k} কপি করুন`} onClick={() => navigator.clipboard?.writeText(v).then(() => toast.success("কপি হয়েছে।"))}><FiCopy /></button> : null}
          </div>
        ))}
      </dl>
      <p className="mt-3 text-xs text-gray-500">মেয়াদ: {formatDate(info.expiresAt, true)} পর্যন্ত। প্রথম লগইনে সদস্যকে নতুন পাসওয়ার্ড তৈরি করতে হবে।</p>
      <div className="mt-5 flex flex-wrap justify-end gap-2">
        <button type="button" className={secondaryButton} onClick={() => navigator.clipboard?.writeText(text).then(() => toast.success("সম্পূর্ণ তথ্য কপি হয়েছে।"))}><FiCopy aria-hidden="true" /> সব কপি</button>
        <button type="button" className={secondaryButton} onClick={print}><FiPrinter aria-hidden="true" /> প্রিন্ট স্লিপ</button>
        <button type="button" className={primaryButton} onClick={onClose}>দিয়েছি, বন্ধ করুন</button>
      </div>
    </Modal>
  );
}

const LOGIN_REASON = {
  wrong_password: "ভুল পাসওয়ার্ড", unknown_username: "অজানা Username", locked: "লক থাকা অবস্থায়", no_password: "পাসওয়ার্ড নেই",
  status_inactive: "নিষ্ক্রিয় অ্যাকাউন্ট", status_suspended: "স্থগিত অ্যাকাউন্ট", temp_password_expired: "অস্থায়ী পাসওয়ার্ডের মেয়াদ শেষ",
  first_login_password_change: "প্রথম লগইন (অস্থায়ী পাসওয়ার্ড)", first_password_set: "নিজের পাসওয়ার্ড তৈরি",
};

export function LoginRow({ row, name }) {
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-sm">
      <span className={`h-2 w-2 shrink-0 rounded-full ${row.success ? "bg-emerald-500" : "bg-rose-500"}`} aria-hidden="true" />
      <span className="font-semibold text-gray-800">{row.success ? "সফল" : "ব্যর্থ"}</span>
      {name ? <span className="text-gray-700">{name}</span> : null}
      <span className="text-gray-500">{LOGIN_REASON[row.reason] || (row.reason ? row.reason : "লগইন")}</span>
      <span className="ml-auto text-xs text-gray-500">{formatDate(row.created_at, true)}</span>
    </li>
  );
}

function ActivityModal({ member, adminUser, onClose, actionLabels }) {
  const [state, setState] = useState({ loading: true });
  useMemo(() => {
    executiveApi.admin(adminUser, { op: "member-activity", id: member.id })
      .then((r) => setState({ logins: r.logins, activity: r.activity }))
      .catch((e) => setState({ error: e.message }));
  }, [adminUser, member.id]);
  return (
    <Modal title={`${member.full_name} — লগইন ও কার্যক্রম`} onClose={onClose} wide>
      {state.loading ? <p className="py-6 text-center text-gray-500">তথ্য আনা হচ্ছে…</p> : null}
      {state.error ? <p role="alert" className="rounded-xl bg-rose-50 p-4 text-rose-800">{state.error}</p> : null}
      {state.logins ? (
        <div className="grid gap-5 lg:grid-cols-2">
          <section>
            <h4 className="font-bold text-gray-800">লগইন ইতিহাস</h4>
            {state.logins.length ? <ul className="mt-2 divide-y divide-gray-100">{state.logins.map((l) => <LoginRow key={l.id} row={l} />)}</ul> : <p className="mt-2 text-sm text-gray-500">এখনও কোনো লগইন নেই।</p>}
          </section>
          <section>
            <h4 className="font-bold text-gray-800">কার্যক্রম</h4>
            {state.activity.length ? (
              <ol className="mt-2 space-y-2 border-l-2 border-gray-100 pl-3">
                {state.activity.map((a) => (
                  <li key={a.id} className="text-sm">
                    <p className="font-semibold text-gray-800">{actionLabels[a.action] || a.action}</p>
                    <p className="text-xs text-gray-500">{a.actor_type === "admin" ? `অ্যাডমিন · ${a.actor_label}` : "সদস্য নিজে"} · {formatDate(a.created_at, true)}</p>
                  </li>
                ))}
              </ol>
            ) : <p className="mt-2 text-sm text-gray-500">কোনো কার্যক্রম নেই।</p>}
          </section>
        </div>
      ) : null}
    </Modal>
  );
}

function MemberActions({ m, act, busy, onEdit, onView, onActivity, onCredentials }) {
  const btn = "inline-flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50";
  const setStatus = (status, confirmText) => {
    const reason = status === "suspended" ? window.prompt("স্থগিতের কারণ (ঐচ্ছিক):") : "";
    if (reason === null) return;
    if (confirmText && !window.confirm(confirmText)) return;
    act({ op: "member-set-status", id: m.id, status, reason: reason || "" });
  };
  return (
    <div className="flex flex-wrap gap-1.5">
      {onView ? <button type="button" className={btn} onClick={onView}><FiEye aria-hidden="true" /> বিস্তারিত</button> : null}
      <button type="button" className={btn} onClick={onEdit}><FiEdit2 aria-hidden="true" /> এডিট</button>
      <button type="button" className={btn} onClick={onActivity}><FiActivity aria-hidden="true" /> লগইন ও কার্যক্রম</button>
      <button type="button" disabled={busy} className={btn} onClick={async () => {
        if (!window.confirm(`${m.full_name}-এর জন্য নতুন অস্থায়ী পাসওয়ার্ড তৈরি করবেন? আগের পাসওয়ার্ড বাতিল হবে এবং সদস্য সব ডিভাইস থেকে লগআউট হবেন।`)) return;
        await act({ op: "member-reset-password", id: m.id }, { after: (r) => r.credentials && onCredentials(r.credentials) });
      }}><FiKey aria-hidden="true" /> পাসওয়ার্ড রিসেট</button>
      {m.status !== "active" ? <button type="button" disabled={busy} className={`${btn} border-emerald-300 text-emerald-700`} onClick={() => setStatus("active")}><FiPlayCircle aria-hidden="true" /> সক্রিয় করুন</button> : null}
      {m.status === "active" ? <button type="button" disabled={busy} className={btn} onClick={() => setStatus("inactive", `${m.full_name}-কে নিষ্ক্রিয় করবেন? তিনি লগইন করতে পারবেন না।`)}><FiPauseCircle aria-hidden="true" /> নিষ্ক্রিয়</button> : null}
      {m.status !== "suspended" ? <button type="button" disabled={busy} className={`${btn} text-amber-700`} onClick={() => setStatus("suspended")}><FiLock aria-hidden="true" /> স্থগিত</button> : null}
      {m.locked ? <button type="button" disabled={busy} className={btn} onClick={() => act({ op: "member-unlock", id: m.id })}><FiUnlock aria-hidden="true" /> লক খুলুন</button> : null}
      <button type="button" disabled={busy} className={`${btn} text-rose-700`} onClick={() => act({ op: "member-delete", id: m.id }, { confirm: `${m.full_name}-কে স্থায়ীভাবে মুছে ফেলবেন? তাঁর কাজ, রিপোর্ট ও বার্তাও মুছে যাবে। অডিট লগ থেকে যাবে।` })}><FiTrash2 aria-hidden="true" /> মুছুন</button>
    </div>
  );
}

export default function AdminMembers({ data, act, busy, adminUser, siteName, actionLabels }) {
  const [category, setCategory] = useState("all");
  const [editing, setEditing] = useState(null);
  const [viewing, setViewing] = useState(null);
  const [activityFor, setActivityFor] = useState(null);
  const [credentials, setCredentials] = useState(null);
  const [q, setQ] = useState("");
  const [designation, setDesignation] = useState("");

  const designations = useMemo(() => [...new Set(data.members.map((m) => m.designation).filter(Boolean))].sort(), [data.members]);
  const committees = useMemo(() => [...new Set(data.members.map((m) => m.committee).filter(Boolean))].sort(), [data.members]);
  const counts = useMemo(() => Object.fromEntries(MEMBER_CATEGORIES.map(([id, , test]) => [id, data.members.filter(test).length])), [data.members]);
  const test = MEMBER_CATEGORIES.find(([id]) => id === category)[2];
  const needle = q.trim().toLowerCase();
  const list = data.members.filter((m) => test(m) && (!designation || m.designation === designation)
    && (!needle || [m.full_name, m.father_name, m.area, m.address, m.mobile, m.username, m.designation, String(m.serial_no)].some((v) => String(v || "").toLowerCase().includes(needle))));
  const nextSerial = data.members.reduce((max, m) => Math.max(max, m.serial_no), 0) + 1;
  const viewed = viewing ? data.members.find((m) => m.id === viewing) : null;
  const common = (m) => ({ m, act, busy, onEdit: () => { setViewing(null); setEditing(toForm(m)); }, onActivity: () => setActivityFor(m), onCredentials: setCredentials });

  return (
    <div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
        {MEMBER_CATEGORIES.map(([id, label]) => (
          <button key={id} type="button" onClick={() => setCategory(id)} aria-pressed={category === id}
            className={`rounded-2xl border p-4 text-left transition ${category === id ? "border-primary bg-primary text-white shadow" : "border-gray-100 bg-white text-gray-700 hover:shadow-md"}`}>
            <p className="text-2xl font-bold">{bnNumber(counts[id])}</p>
            <p className={`text-sm ${category === id ? "text-white/90" : "text-gray-500"}`}>{label}</p>
          </button>
        ))}
      </div>

      <div className="mt-5 flex flex-col gap-3 lg:flex-row lg:items-end">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="নাম, Username, এলাকা, মোবাইল বা ক্রমিক দিয়ে খুঁজুন" className={`${inputClass} lg:flex-1`} aria-label="সদস্য খুঁজুন" />
        <select value={designation} onChange={(e) => setDesignation(e.target.value)} className={`${inputClass} lg:w-56`} aria-label="পদবি অনুযায়ী">
          <option value="">সব পদবি</option>
          {designations.map((d) => <option key={d} value={d}>{d}</option>)}
        </select>
        <button type="button" onClick={() => setEditing({ ...emptyMember, serialNo: String(nextSerial) })} className={`${primaryButton} shrink-0`}><FiUserPlus aria-hidden="true" /> নতুন নির্বাহী সদস্য</button>
      </div>

      <div className="mt-4 overflow-hidden rounded-2xl border border-gray-100 bg-white shadow-sm">
        {list.length ? (
          <ul className="divide-y divide-gray-100">
            {list.map((m) => (
              <li key={m.id} className="p-4">
                <div className="flex flex-wrap items-start gap-3">
                  <MemberAvatar member={m} size="h-12 w-12" text="text-base" />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-md bg-gray-100 px-1.5 text-xs font-bold text-gray-600">#{bnNumber(m.serial_no)}</span>
                      <button type="button" onClick={() => setViewing(m.id)} className="font-bold text-gray-800 hover:text-primary">{m.full_name}</button>
                      <Badge map={MEMBER_STATUS} value={m.status} />
                      {isNewMember(m) ? <span className="rounded-full bg-sky-100 px-2 py-0.5 text-xs font-semibold text-sky-800">নতুন</span> : null}
                      {m.first_login_pending ? <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${m.temp_password_expired ? "bg-rose-100 text-rose-800" : "bg-amber-100 text-amber-800"}`}>{m.temp_password_expired ? "অস্থায়ী পাসওয়ার্ডের মেয়াদ শেষ" : "প্রথম লগইন বাকি"}</span> : null}
                      {!m.has_password ? <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800">পাসওয়ার্ড দেওয়া হয়নি</span> : null}
                      {m.locked ? <span className="rounded-full bg-rose-600 px-2 py-0.5 text-xs font-semibold text-white">সাময়িক লক</span> : null}
                    </div>
                    <p className="mt-1 text-sm text-gray-600">
                      <span className="font-mono text-gray-800">@{m.username}</span> · {m.designation || "পদবি নেই"} · পিতা: {m.father_name} · {m.area} · {m.mobile}
                    </p>
                    <p className="mt-0.5 text-xs text-gray-500">সর্বশেষ লগইন: {formatDate(m.last_login_at, true) || "এখনও নয়"}{m.committee ? ` · ${m.committee}` : ""}{m.term_label ? ` · মেয়াদ ${m.term_label}` : ""}</p>
                  </div>
                </div>
                <div className="mt-3"><MemberActions {...common(m)} onView={() => setViewing(m.id)} /></div>
              </li>
            ))}
          </ul>
        ) : (
          <div className="p-4"><EmptyState icon={FiUsers} title={data.members.length ? "এই তালিকায় কোনো সদস্য নেই" : "এখনও কোনো নির্বাহী সদস্য নেই"} text={data.members.length ? "" : "“নতুন নির্বাহী সদস্য” বোতামে চাপ দিয়ে প্রথম সদস্য যুক্ত করুন।"} /></div>
        )}
      </div>

      {editing ? (
        <Modal title={editing.id ? "সদস্যের তথ্য এডিট" : "নতুন নির্বাহী সদস্য"} onClose={() => setEditing(null)} wide>
          <MemberForm initial={editing} busy={busy} designations={designations} committees={committees} onCancel={() => setEditing(null)} onSubmit={async (form) => {
            const { photoUrl, ...payload } = form;
            void photoUrl;
            const ok = await act({ op: editing.id ? "member-update" : "member-create", ...payload }, { after: (r) => r.credentials && setCredentials(r.credentials) });
            if (ok) setEditing(null);
          }} />
        </Modal>
      ) : null}

      {viewed ? (
        <Modal title="সদস্যের বিস্তারিত" onClose={() => setViewing(null)} wide>
          <div className="flex items-center gap-4">
            <MemberAvatar member={viewed} size="h-20 w-20" text="text-2xl" />
            <div>
              <h3 className="text-xl font-bold text-gray-800">{viewed.full_name}</h3>
              <p className="text-sm text-gray-600">{viewed.designation || "পদবি নেই"}</p>
              <div className="mt-1 flex gap-2"><Badge map={MEMBER_STATUS} value={viewed.status} />{isNewMember(viewed) ? <span className="rounded-full bg-sky-100 px-2 py-0.5 text-xs font-semibold text-sky-800">নতুন</span> : null}</div>
            </div>
          </div>
          <dl className="mt-5 grid gap-3 text-sm sm:grid-cols-2">
            {[
              ["ক্রমিক", bnNumber(viewed.serial_no)], ["Username", `@${viewed.username}`], ["পিতার নাম", viewed.father_name], ["মোবাইল", viewed.mobile],
              ["এলাকা", viewed.area], ["ঠিকানা", viewed.address || "—"], ["কমিটি", viewed.committee || "—"], ["মেয়াদ", viewed.term_label || "—"],
              ["পাসওয়ার্ড", viewed.first_login_pending ? `অস্থায়ী (${formatDate(viewed.temp_password_expires_at, true)} পর্যন্ত)` : viewed.has_password ? `নিজের (${formatDate(viewed.password_changed_at, true) || "পরিবর্তনের তারিখ নেই"})` : "দেওয়া হয়নি"],
              ["সর্বশেষ লগইন", formatDate(viewed.last_login_at, true) || "—"], ["ভুল চেষ্টা", bnNumber(viewed.failed_attempts)],
              ["স্থগিত", viewed.suspended_at ? `${formatDate(viewed.suspended_at, true)}${viewed.extra?.suspension_reason ? ` · ${viewed.extra.suspension_reason}` : ""}` : "—"],
              ["এন্ট্রি", `${formatDate(viewed.created_at, true)} · ${viewed.created_by || ""}`], ["পাবলিক তালিকা", viewed.show_in_directory ? "দেখানো হয়" : "লুকানো"],
            ].map(([k, v]) => <div key={k} className="rounded-xl bg-gray-50 p-3"><dt className="text-xs text-gray-500">{k}</dt><dd className="break-words font-semibold text-gray-800">{v}</dd></div>)}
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
            <p className="mt-2 text-xs text-gray-500">নির্বাহী সদস্যরা নতুন সদস্য তৈরি, অন্যের তথ্য পরিবর্তন বা আর্থিক অনুমোদন দিতে পারেন না।</p>
          </div>
          <div className="mt-5"><MemberActions {...common(viewed)} /></div>
        </Modal>
      ) : null}

      {activityFor ? <ActivityModal member={activityFor} adminUser={adminUser} actionLabels={actionLabels} onClose={() => setActivityFor(null)} /> : null}
      {credentials ? <CredentialsModal info={credentials} siteName={siteName} onClose={() => setCredentials(null)} /> : null}
    </div>
  );
}
