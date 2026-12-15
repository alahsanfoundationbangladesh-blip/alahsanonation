/* eslint-disable react/prop-types */
import { useCallback, useEffect, useMemo, useState } from "react";
import toast from "react-hot-toast";
import {
  FiAlertTriangle, FiBarChart2, FiBell, FiCheckSquare, FiDollarSign, FiFileText, FiList, FiLogIn, FiMessageCircle, FiMessageSquare,
  FiEdit2, FiPrinter, FiRefreshCw, FiShield, FiTrash2, FiUsers,
} from "react-icons/fi";
import { executiveApi } from "../../utils/executiveApi";
import { useBranding } from "../../context/BrandingContext";
import {
  ADVICE_KIND, Attachments, Badge, EmptyState, NOTICE_CATEGORY, PRIORITY, REVIEW_STATUS, TASK_STATUS,
  bnNumber, formatDate, inputClass, labelClass, primaryButton, secondaryButton,
} from "./ui";
import AdminMembers, { LoginRow } from "./AdminMembers";
import AdminComms from "./AdminComms";
import AdminPdf from "./AdminPdf";
import AdminAnalytics from "./AdminAnalytics";

const SUB_TABS = [
  ["members", "সদস্য", FiUsers],
  ["analytics", "রিপোর্ট ও পরিসংখ্যান", FiBarChart2],
  ["pdf", "PDF তালিকা", FiPrinter],
  ["messages", "যোগাযোগ ও নোটিফিকেশন", FiMessageCircle],
  ["tasks", "দায়িত্ব / কাজ", FiCheckSquare],
  ["reports", "জমা দেওয়া রিপোর্ট", FiFileText],
  ["notices", "নোটিশ বোর্ড", FiBell],
  ["advice", "পরামর্শ", FiMessageSquare],
  ["logins", "লগইন ইতিহাস", FiLogIn],
  ["finance", "আর্থিক অনুমোদন", FiDollarSign],
  ["audit", "অডিট লগ", FiList],
  ["security", "নিরাপত্তা", FiShield],
];

export default function ExecutiveAdmin({ adminUser }) {
  const { settings } = useBranding();
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [sub, setSub] = useState("members");
  const [busy, setBusy] = useState(false);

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
      if (result.message && !result.credentials) toast.success(result.message);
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
  const badges = useMemo(() => {
    if (!data) return {};
    return {
      members: data.members.filter((m) => m.locked).length,
      advice: data.adviceResponses.filter((r) => r.status === "submitted").length,
      tasks: data.assignments.filter((a) => a.status === "submitted").length,
      reports: data.reports.filter((r) => r.status === "submitted").length,
      messages: data.messages.filter((m) => m.sender_type === "member" && !m.read_at).length,
      finance: data.financialRequests.filter((r) => r.status === "pending").length,
    };
  }, [data]);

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
  const brand = { siteName: settings.siteName, logo: settings.logo };

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-gray-800">১৩. নির্বাহী সদস্য ব্যবস্থাপনা</h2>
          <p className="mt-1 text-sm text-gray-600">সদস্যের অ্যাকাউন্ট, Username ও পাসওয়ার্ড, দায়িত্ব, রিপোর্ট, যোগাযোগ, PDF ও পরিসংখ্যান।</p>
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
        {sub === "members" ? <AdminMembers {...ctx} adminUser={adminUser} siteName={settings.siteName} actionLabels={ACTION_LABELS} /> : null}
        {sub === "analytics" ? <AdminAnalytics data={data} {...brand} /> : null}
        {sub === "pdf" ? <AdminPdf data={data} {...brand} /> : null}
        {sub === "messages" ? <AdminComms {...ctx} /> : null}
        {sub === "notices" ? <Notices {...ctx} /> : null}
        {sub === "advice" ? <Advice {...ctx} /> : null}
        {sub === "tasks" ? <Tasks {...ctx} /> : null}
        {sub === "reports" ? <Reports {...ctx} /> : null}
        {sub === "logins" ? <LoginLog {...ctx} /> : null}
        {sub === "finance" ? <Finance {...ctx} adminEmail={adminUser?.email} /> : null}
        {sub === "audit" ? <Audit {...ctx} /> : null}
        {sub === "security" ? <Security /> : null}
      </div>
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
  const approved = data.members.filter((m) => m.status === "active");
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
          <legend className={labelClass}>যাঁদের কাজ দেবেন (শুধু সক্রিয় সদস্য)</legend>
          {approved.length ? (
            <div className="mt-2 flex flex-wrap gap-2">
              <button type="button" onClick={() => setForm({ ...form, memberIds: form.memberIds.length === approved.length ? [] : approved.map((m) => m.id) })} className="rounded-full bg-gray-800 px-3 py-1 text-xs font-semibold text-white">{form.memberIds.length === approved.length ? "সব বাদ" : "সবাই"}</button>
              {approved.map((m) => (
                <label key={m.id} className={`cursor-pointer rounded-full px-3 py-1 text-xs font-semibold ring-1 ring-inset ${form.memberIds.includes(m.id) ? "bg-primary text-white ring-primary" : "bg-white text-gray-700 ring-gray-200"}`}>
                  <input type="checkbox" className="sr-only" checked={form.memberIds.includes(m.id)} onChange={() => toggle(m.id)} />{m.full_name}
                </label>
              ))}
            </div>
          ) : <p className="mt-1 text-sm text-gray-500">এখনও কোনো সক্রিয় সদস্য নেই।</p>}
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
                    {a.status === "declined" ? <p className="mt-2 rounded-lg bg-gray-50 px-3 py-2 text-xs text-gray-700"><span className="font-semibold">প্রত্যাখ্যানের কারণ:</span> {a.decline_reason || "—"}</p> : null}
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
  "member.status_active": "অ্যাকাউন্ট সক্রিয়", "member.status_inactive": "অ্যাকাউন্ট নিষ্ক্রিয়", "member.status_suspended": "অ্যাকাউন্ট স্থগিত",
  "member.first_login": "প্রথম লগইন (অস্থায়ী পাসওয়ার্ড)", "member.first_password_set": "নিজের পাসওয়ার্ড তৈরি", "member.login_failed": "ব্যর্থ লগইন", "member.locked": "অ্যাকাউন্ট সাময়িক লক", "member.temp_password_issued": "অস্থায়ী পাসওয়ার্ড দেওয়া",
  "task.declined": "কাজ প্রত্যাখ্যান", "message.reminder_sent": "রিমাইন্ডার পাঠানো", "message.suggestion_sent": "পরামর্শ পাঠানো", "message.complaint_sent": "অভিযোগ পাঠানো",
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

function LoginLog({ data, membersById }) {
  const [filter, setFilter] = useState("all");
  const rows = data.loginHistory.filter((r) => filter === "all" || (filter === "ok" ? r.success : !r.success));
  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-gray-600">সর্বশেষ ৫০০টি লগইন চেষ্টা। IP ঠিকানা এক-মুখী hash হিসেবে রাখা হয়।</p>
        <select value={filter} onChange={(e) => setFilter(e.target.value)} className="select select-bordered select-sm" aria-label="ফলাফল অনুযায়ী">
          <option value="all">সব</option><option value="ok">সফল</option><option value="fail">ব্যর্থ</option>
        </select>
      </div>
      <ul className="mt-3 divide-y divide-gray-100 rounded-2xl border border-gray-100 bg-white px-4">
        {rows.map((r) => <LoginRow key={r.id} row={r} name={membersById.get(r.member_id)?.full_name || (r.username ? `@${r.username}` : "অজানা")} />)}
        {!rows.length ? <li className="py-6 text-center text-sm text-gray-500">কোনো লগইন রেকর্ড নেই।</li> : null}
      </ul>
    </div>
  );
}

function Security() {
  return (
    <div className="max-w-3xl space-y-4">
      <div className="rounded-2xl bg-gray-50 p-5 text-sm text-gray-700">
        <p className="font-bold text-gray-800">নিরাপত্তা ব্যবস্থা</p>
        <ul className="mt-3 list-disc space-y-1.5 pl-5">
          <li>নির্বাহী সদস্যের অ্যাকাউন্ট শুধু অ্যাডমিন তৈরি করতে পারেন; নিজে থেকে নিবন্ধনের কোনো পথ নেই।</li>
          <li>পাসওয়ার্ড scrypt দিয়ে hash করে রাখা হয়; ডাটাবেজে কখনো সাধারণ লেখা হিসেবে থাকে না। অস্থায়ী পাসওয়ার্ড শুধু তৈরির মুহূর্তে একবার অ্যাডমিনকে দেখানো হয়।</li>
          <li>অস্থায়ী পাসওয়ার্ডের মেয়াদ ৭ দিন; প্রথম লগইনে নতুন পাসওয়ার্ড তৈরি না করলে ড্যাশবোর্ডে ঢোকা যায় না।</li>
          <li>৫ বার ভুল পাসওয়ার্ডে অ্যাকাউন্ট ৩০ মিনিট লক; প্রতিটি IP ও Username-এ রেট লিমিট।</li>
          <li>পাসওয়ার্ড রিসেট, নিষ্ক্রিয় বা স্থগিত করলে সদস্য সব ডিভাইস থেকে সঙ্গে সঙ্গে লগআউট হন।</li>
          <li>সব তথ্য শুধু সার্ভার API দিয়ে পড়া-লেখা হয়; ব্রাউজার থেকে সরাসরি ডাটাবেজে প্রবেশ RLS দিয়ে বন্ধ। সদস্য শুধু নিজের তথ্য দেখতে পারেন।</li>
          <li>গুরুত্বপূর্ণ সব কাজ অডিট লগে থাকে, যা ডাটাবেজ স্তরে পরিবর্তন বা মুছে ফেলা যায় না।</li>
          <li>কোনো SMS OTP বা পেইড SMS সেবা ব্যবহার হয় না। সাধারণ ব্যবহারকারীদের Google লগইন আলাদা ও অপরিবর্তিত।</li>
        </ul>
      </div>
    </div>
  );
}
