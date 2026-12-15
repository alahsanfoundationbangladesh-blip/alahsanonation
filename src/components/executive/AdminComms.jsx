/* eslint-disable react/prop-types */
import { useEffect, useMemo, useState } from "react";
import { FiBell, FiSend } from "react-icons/fi";
import { MESSAGE_KIND, bnNumber, formatDate, inputClass, labelClass, primaryButton } from "./ui";

const KIND_TONE = {
  suggestion: "bg-sky-100 text-sky-800", complaint: "bg-rose-100 text-rose-800", general: "bg-gray-100 text-gray-700",
  announcement: "bg-indigo-100 text-indigo-800", notice: "bg-amber-100 text-amber-800", task: "bg-emerald-100 text-emerald-800", reminder: "bg-orange-100 text-orange-800", personal: "bg-gray-100 text-gray-700",
};

export function KindChip({ kind }) {
  if (!kind || !MESSAGE_KIND[kind]) return null;
  return <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${KIND_TONE[kind] || "bg-gray-100"}`}>{MESSAGE_KIND[kind]}</span>;
}

function Composer({ data, act, busy, preset }) {
  const active = data.members.filter((m) => m.status === "active");
  const [form, setForm] = useState({ target: "all-active", memberIds: [], kind: "announcement", subject: "", body: "", important: false });
  useEffect(() => { if (preset) setForm((f) => ({ ...f, target: "selected", memberIds: [preset], kind: "personal" })); }, [preset]);
  const toggle = (id) => setForm((f) => ({ ...f, memberIds: f.memberIds.includes(id) ? f.memberIds.filter((x) => x !== id) : [...f.memberIds, id] }));
  const isReminder = form.kind === "reminder";
  const send = async (e) => {
    e.preventDefault();
    const payload = { op: isReminder ? "reminder-send" : "message-send", kind: form.kind, subject: form.subject, body: form.body, important: form.important, target: form.target === "selected" ? undefined : form.target, memberIds: form.target === "selected" ? form.memberIds : undefined };
    if (await act(payload)) setForm((f) => ({ ...f, subject: "", body: "", important: false }));
  };
  return (
    <form onSubmit={send} className="space-y-3 rounded-2xl border border-gray-100 bg-gray-50 p-4">
      <h3 className="flex items-center gap-2 font-bold text-gray-800"><FiSend aria-hidden="true" /> নোটিশ / নির্দেশনা পাঠান</h3>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className={labelClass}>ধরন
          <select value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })} className={inputClass}>
            {["personal", "announcement", "notice", "task", "reminder"].map((k) => <option key={k} value={k}>{MESSAGE_KIND[k]}</option>)}
          </select>
        </label>
        <label className={labelClass}>প্রাপক
          <select value={form.target} onChange={(e) => setForm({ ...form, target: e.target.value })} className={inputClass}>
            <option value="all-active">সকল সক্রিয় সদস্য ({bnNumber(active.length)})</option>
            <option value="selected">নির্দিষ্ট সদস্য</option>
            <option value="pending-work">যাঁদের হাতে চলমান কাজ আছে</option>
          </select>
        </label>
      </div>
      {form.target === "selected" ? (
        <div className="max-h-48 overflow-y-auto rounded-xl border border-gray-200 bg-white p-2">
          {active.map((m) => (
            <label key={m.id} className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-gray-50">
              <input type="checkbox" className="checkbox checkbox-sm checkbox-primary" checked={form.memberIds.includes(m.id)} onChange={() => toggle(m.id)} />
              {m.full_name} <span className="text-xs text-gray-500">{m.designation}</span>
            </label>
          ))}
          {!active.length ? <p className="p-2 text-sm text-gray-500">কোনো সক্রিয় সদস্য নেই।</p> : null}
        </div>
      ) : null}
      <input value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} placeholder={isReminder ? "বিষয় (যেমন: মাসিক রিপোর্ট জমার রিমাইন্ডার)" : "বিষয় (ঐচ্ছিক)"} className={inputClass} aria-label="বিষয়" />
      <textarea rows="4" value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} required placeholder="বার্তা লিখুন" className={inputClass} aria-label="বার্তা" />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.important || form.kind === "notice"} disabled={form.kind === "notice"} onChange={(e) => setForm({ ...form, important: e.target.checked })} className="checkbox checkbox-sm checkbox-primary" /> গুরুত্বপূর্ণ হিসেবে চিহ্নিত</label>
        <button type="submit" disabled={busy || (form.target === "selected" && !form.memberIds.length)} className={primaryButton}><FiSend aria-hidden="true" /> পাঠান</button>
      </div>
      <p className="text-xs text-gray-500">সদস্যরা ড্যাশবোর্ডে নোটিফিকেশন দেখবেন। নতুন কাজ দিলে কাজের নোটিফিকেশন নিজে থেকেই যায়।</p>
    </form>
  );
}

export default function AdminComms({ data, act, busy, membersById }) {
  const threads = useMemo(() => {
    const map = new Map();
    for (const msg of data.messages) map.set(msg.member_id, [...(map.get(msg.member_id) || []), msg]);
    return map;
  }, [data.messages]);
  const [selected, setSelected] = useState("");
  const [kindFilter, setKindFilter] = useState("");
  const [reply, setReply] = useState("");
  const unreadFor = (id) => (threads.get(id) || []).filter((m) => m.sender_type === "member" && !m.read_at).length;
  const lastAt = (id) => (threads.get(id) || []).at(-1)?.created_at || "";
  const people = [...threads.keys()].filter((id) => membersById.has(id)).sort((a, b) => unreadFor(b) - unreadFor(a) || lastAt(b).localeCompare(lastAt(a)));
  const thread = (threads.get(selected) || []).filter((m) => !kindFilter || m.kind === kindFilter);

  useEffect(() => {
    if (selected && unreadFor(selected) > 0) act({ op: "message-mark-read", memberId: selected });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected]);

  const inbox = data.messages.filter((m) => m.sender_type === "member");
  const tally = (k) => inbox.filter((m) => m.kind === k).length;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-3 gap-3">
        {[["suggestion", "পরামর্শ"], ["complaint", "অভিযোগ"], ["general", "সাধারণ বার্তা"]].map(([k, label]) => (
          <div key={k} className="rounded-2xl border border-gray-100 bg-white p-4"><p className="text-2xl font-bold text-gray-800">{bnNumber(tally(k))}</p><p className="text-sm text-gray-500">সদস্যদের {label}</p></div>
        ))}
      </div>
      <Composer data={data} act={act} busy={busy} />

      <div className="grid gap-4 lg:grid-cols-[280px_1fr]">
        <div className="space-y-1.5">
          <h3 className="px-1 font-bold text-gray-800">কথোপকথন</h3>
          {people.map((id) => {
            const m = membersById.get(id);
            return (
              <button key={id} type="button" onClick={() => setSelected(id)} className={`flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-left text-sm ${selected === id ? "bg-primary text-white" : "bg-white text-gray-700 ring-1 ring-gray-100 hover:bg-gray-50"}`}>
                <span className="min-w-0"><span className="block truncate font-semibold">{m.full_name}</span><span className={`block truncate text-xs ${selected === id ? "text-white/80" : "text-gray-500"}`}>{formatDate(lastAt(id), true)}</span></span>
                {unreadFor(id) ? <span className="rounded-full bg-rose-500 px-1.5 text-xs text-white">{bnNumber(unreadFor(id))}</span> : null}
              </button>
            );
          })}
          {!people.length ? <p className="px-1 text-sm text-gray-500">এখনও কোনো বার্তা নেই।</p> : null}
        </div>
        <div className="rounded-2xl border border-gray-100 bg-white p-4">
          {!selected ? <p className="flex flex-col items-center gap-2 py-12 text-center text-sm text-gray-500"><FiBell className="text-2xl" aria-hidden="true" />বাম দিক থেকে একজন সদস্য নির্বাচন করুন।</p> : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-bold text-gray-800">{membersById.get(selected)?.full_name}</h3>
                <select value={kindFilter} onChange={(e) => setKindFilter(e.target.value)} className="select select-bordered select-sm" aria-label="ধরন অনুযায়ী">
                  <option value="">সব ধরন</option>
                  {Object.entries(MESSAGE_KIND).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
              </div>
              <div className="mt-3 max-h-[28rem] space-y-2 overflow-y-auto">
                {thread.length ? thread.map((m) => (
                  <div key={m.id} className={`flex ${m.sender_type === "admin" ? "justify-end" : "justify-start"}`}>
                    <div className={`max-w-[85%] rounded-2xl px-3 py-2 text-sm ${m.sender_type === "admin" ? "bg-primary text-white" : "bg-gray-100 text-gray-800"} ${m.important ? "ring-2 ring-amber-400" : ""}`}>
                      <p className="flex flex-wrap items-center gap-1.5 text-[11px] opacity-90">{m.sender_type === "admin" ? "অ্যাডমিন" : "সদস্য"} · {formatDate(m.created_at, true)}{m.read_at && m.sender_type === "admin" ? " · পড়েছেন" : ""} <KindChip kind={m.kind} /></p>
                      {m.subject ? <p className="font-semibold">{m.subject}</p> : null}
                      <p className="whitespace-pre-line">{m.body}</p>
                    </div>
                  </div>
                )) : <p className="py-4 text-center text-sm text-gray-500">এই ধরনের বার্তা নেই।</p>}
              </div>
              <form className="mt-4 flex gap-2 border-t border-gray-100 pt-3" onSubmit={async (e) => { e.preventDefault(); if (await act({ op: "message-send", kind: "personal", memberIds: [selected], body: reply })) setReply(""); }}>
                <input value={reply} onChange={(e) => setReply(e.target.value)} required placeholder="ব্যক্তিগত উত্তর লিখুন" className={`${inputClass} mt-0`} aria-label="উত্তর" />
                <button type="submit" disabled={busy} className={`${primaryButton} shrink-0`}><FiSend aria-hidden="true" /> পাঠান</button>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
