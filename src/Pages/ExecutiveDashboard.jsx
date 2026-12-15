/* eslint-disable react/prop-types */
import { useCallback, useEffect, useMemo, useState } from "react";
import { Helmet } from "react-helmet";
import toast from "react-hot-toast";
import { useNavigate } from "react-router-dom";
import {
  FiAtSign, FiBell, FiCalendar, FiCheckSquare, FiClipboard, FiClock, FiDollarSign, FiFileText, FiHome, FiLock, FiLogOut, FiMapPin,
  FiMessageCircle, FiMessageSquare, FiPaperclip, FiPhone, FiRefreshCw, FiSend, FiUser, FiUsers, FiXCircle,
} from "react-icons/fi";
import { useBranding } from "../context/BrandingContext";
import { KindChip } from "../components/executive/AdminComms";
import { executiveApi, fileToAttachment, getExecutiveSession, saveExecutiveSession } from "../utils/executiveApi";
import {
  ADVICE_KIND, Attachments, Badge, EmptyState, MESSAGE_KIND, MemberAvatar, NOTICE_CATEGORY, PRIORITY, REVIEW_STATUS, TASK_STATUS,
  bnNumber, formatDate, inputClass, labelClass, primaryButton, secondaryButton,
} from "../components/executive/ui";

function FilePicker({ files, setFiles, id }) {
  const [busy, setBusy] = useState(false);
  const onChange = async (event) => {
    const picked = Array.from(event.target.files || []);
    event.target.value = "";
    if (!picked.length) return;
    if (files.length + picked.length > 3) {
      toast.error("সর্বোচ্চ ৩টি ফাইল দেওয়া যাবে।");
      return;
    }
    setBusy(true);
    try {
      const converted = [];
      for (const file of picked) converted.push(await fileToAttachment(file));
      setFiles([...files, ...converted]);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div>
      <label htmlFor={id} className={`${secondaryButton} cursor-pointer text-sm`}>
        <FiPaperclip aria-hidden="true" /> {busy ? "প্রস্তুত হচ্ছে…" : "ছবি / PDF সংযুক্ত করুন"}
      </label>
      <input id={id} type="file" accept="image/png,image/jpeg,image/webp,application/pdf" multiple className="sr-only" onChange={onChange} />
      {files.length ? (
        <ul className="mt-2 flex flex-wrap gap-2">
          {files.map((file, index) => (
            <li key={`${file.name}-${index}`} className="inline-flex items-center gap-2 rounded-lg bg-gray-100 px-2.5 py-1 text-xs text-gray-700">
              {file.name}
              <button type="button" onClick={() => setFiles(files.filter((_, i) => i !== index))} className="font-bold text-gray-500 hover:text-rose-600" aria-label={`${file.name} বাদ দিন`}>×</button>
            </li>
          ))}
        </ul>
      ) : <p className="mt-1.5 text-xs text-gray-500">সর্বোচ্চ ৩টি ফাইল; ছবি স্বয়ংক্রিয়ভাবে ছোট করা হবে, PDF ২ MB পর্যন্ত।</p>}
    </div>
  );
}

function SectionTitle({ title, text }) {
  return (
    <div className="mb-5">
      <h2 className="text-2xl font-bold text-gray-800">{title}</h2>
      {text ? <p className="mt-1 text-sm text-gray-500">{text}</p> : null}
    </div>
  );
}

const Card = ({ children, className = "" }) => <div className={`rounded-2xl border border-gray-100 bg-white p-5 shadow-sm ${className}`}>{children}</div>;

const ExecutiveDashboard = () => {
  const { settings } = useBranding();
  const navigate = useNavigate();
  const [session, setSession] = useState(() => getExecutiveSession());
  const [data, setData] = useState(null);
  const [loadError, setLoadError] = useState("");
  const [tab, setTab] = useState("overview");
  const [busy, setBusy] = useState(false);

  const logout = useCallback((message) => {
    saveExecutiveSession(null);
    setSession(null);
    if (message) toast(message);
    navigate("/executive-members/login", { replace: true });
  }, [navigate]);

  const load = useCallback(async () => {
    if (!session?.token) return;
    try {
      const result = await executiveApi.me(session.token);
      setData(result);
      setLoadError("");
    } catch (err) {
      if (err.status === 401 || err.status === 403) logout(err.message);
      else setLoadError(err.message);
    }
  }, [session, logout]);

  useEffect(() => {
    if (!session?.token) navigate("/executive-members/login", { replace: true });
    else load();
  }, [session, load, navigate]);

  const act = async (payload, { reset } = {}) => {
    setBusy(true);
    try {
      const result = await executiveApi.member(session.token, payload);
      if (result.token) {
        const next = { ...session, token: result.token };
        saveExecutiveSession(next);
        setSession(next);
      }
      if (result.message) toast.success(result.message);
      reset?.();
      await load();
      return true;
    } catch (err) {
      if (err.status === 401) logout(err.message);
      else toast.error(err.message);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const member = data?.member;
  const unread = useMemo(() => (data?.messages || []).filter((m) => m.sender_type === "admin" && !m.read_at).length, [data]);
  const newTasks = useMemo(() => (data?.tasks || []).filter((t) => ["assigned", "returned"].includes(t.status)).length, [data]);
  const openAdvice = useMemo(() => (data?.adviceRequests || []).filter((r) => r.status === "open").length, [data]);
  const newNotices = useMemo(() => {
    const seen = data?.member?.noticesSeenAt ? Date.parse(data.member.noticesSeenAt) : 0;
    return (data?.notices || []).filter((n) => Date.parse(n.created_at) > seen).length;
  }, [data]);

  useEffect(() => {
    if (tab === "notices" && newNotices > 0 && session?.token) {
      executiveApi.member(session.token, { op: "mark-notices-seen" }).then(load).catch(() => {});
    }
  }, [tab, newNotices, session, load]);

  useEffect(() => {
    if (tab === "messages" && unread > 0 && session?.token) {
      executiveApi.member(session.token, { op: "mark-read" }).then(load).catch(() => {});
    }
  }, [tab, unread, session, load]);

  if (!session?.token) return null;
  if (!data) {
    return (
      <main className="py-16 text-center">
        {loadError ? (
          <div role="alert" className="mx-auto max-w-md rounded-2xl border border-rose-200 bg-rose-50 p-5 text-rose-800">
            {loadError}
            <button type="button" onClick={load} className={`${secondaryButton} mt-4`}>আবার চেষ্টা করুন</button>
          </div>
        ) : <span className="loading loading-dots loading-lg text-primary" aria-label="লোড হচ্ছে" />}
      </main>
    );
  }

  const tabs = [
    ["overview", "ড্যাশবোর্ড", FiHome, 0],
    ["notices", "নোটিশ বোর্ড", FiBell, newNotices],
    ["advice", "পরামর্শ ও মতামত", FiMessageSquare, openAdvice],
    ["tasks", "আমার কাজ", FiCheckSquare, newTasks],
    ["reports", "রিপোর্ট", FiFileText, 0],
    ["messages", "যোগাযোগ", FiMessageCircle, unread],
    ...(member.permissions?.includes("finance_propose") ? [["finance", "আর্থিক প্রস্তাব", FiDollarSign, 0]] : []),
    ["history", "আমার কার্যক্রমের ইতিহাস", FiClock, 0],
    ["security", "পাসওয়ার্ড", FiLock, 0],
  ];

  return (
    <main className="pb-10">
      <Helmet><title>নির্বাহী সদস্য ড্যাশবোর্ড - {settings.siteName}</title></Helmet>

      <header className="relative overflow-hidden rounded-3xl bg-primary p-6 text-white shadow-lg sm:p-8">
        <div aria-hidden="true" className="absolute -right-12 -top-12 h-44 w-44 rounded-full bg-white/10" />
        <div className="relative flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <MemberAvatar member={member} size="h-16 w-16 sm:h-20 sm:w-20" text="text-2xl" />
            <div>
              <p className="text-sm text-white/80">নির্বাহী সদস্য · ক্রমিক #{bnNumber(member.serialNo)} · <span className="font-mono">@{member.username}</span></p>
              <h1 className="text-2xl font-bold sm:text-3xl">{member.fullName}</h1>
              {member.designation ? <p className="mt-0.5 font-semibold text-white/90">{member.designation}</p> : null}
            </div>
          </div>
          <div className="flex gap-2">
            <button type="button" onClick={load} className="inline-flex items-center gap-2 rounded-xl bg-white/15 px-4 py-2.5 text-sm font-semibold hover:bg-white/25"><FiRefreshCw aria-hidden="true" /> রিফ্রেশ</button>
            <button type="button" onClick={() => logout("লগআউট হয়েছে।")} className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-semibold text-primary hover:opacity-90"><FiLogOut aria-hidden="true" /> লগআউট</button>
          </div>
        </div>
      </header>

      <div className="mt-6 grid gap-6 lg:grid-cols-[240px_1fr]">
        <nav aria-label="ড্যাশবোর্ড মেনু" className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 lg:sticky lg:top-4 lg:mx-0 lg:h-fit lg:flex-col lg:overflow-visible lg:rounded-2xl lg:border lg:border-gray-100 lg:bg-white lg:p-3 lg:shadow-sm">
          {tabs.map(([id, label, Icon, count]) => (
            <button key={id} type="button" onClick={() => setTab(id)} aria-current={tab === id ? "page" : undefined}
              className={`flex shrink-0 items-center gap-2.5 whitespace-nowrap rounded-xl px-4 py-2.5 text-sm font-semibold transition ${tab === id ? "bg-primary text-white shadow" : "bg-white text-gray-700 hover:bg-gray-100 lg:bg-transparent"}`}>
              <Icon aria-hidden="true" /> <span className="flex-1 text-left">{label}</span>
              {count > 0 ? <span className={`rounded-full px-2 py-0.5 text-xs ${tab === id ? "bg-white/25" : "bg-rose-100 text-rose-700"}`}>{bnNumber(count)}</span> : null}
            </button>
          ))}
        </nav>

        <section className="min-w-0">
          {tab === "overview" ? <Overview data={data} setTab={setTab} counts={{ unread, newTasks, openAdvice, newNotices }} /> : null}
          {tab === "notices" ? <Notices notices={data.notices} /> : null}
          {tab === "advice" ? <Advice data={data} act={act} busy={busy} /> : null}
          {tab === "tasks" ? <Tasks tasks={data.tasks} act={act} busy={busy} /> : null}
          {tab === "reports" ? <Reports reports={data.reports} act={act} busy={busy} /> : null}
          {tab === "messages" ? <Messages messages={data.messages} tasks={data.tasks} act={act} busy={busy} /> : null}
          {tab === "finance" ? <Finance requests={data.financialRequests} act={act} busy={busy} /> : null}
          {tab === "history" ? <History data={data} /> : null}
          {tab === "security" ? <Security act={act} busy={busy} member={member} /> : null}
        </section>
      </div>
    </main>
  );
};

function Overview({ data, setTab, counts }) {
  const m = data.member;
  const stats = [
    ["নতুন / ফেরত কাজ", counts.newTasks, "tasks", FiCheckSquare],
    ["অপঠিত বার্তা", counts.unread, "messages", FiMessageCircle],
    ["খোলা পরামর্শ আহ্বান", counts.openAdvice, "advice", FiMessageSquare],
    ["নতুন নোটিশ", counts.newNotices, "notices", FiBell],
  ];
  const latest = data.notices.slice(0, 3);
  const instructions = data.messages.filter((x) => x.sender_type === "admin" && ["notice", "announcement", "reminder", "task"].includes(x.kind)).slice(-4).reverse();
  const active = data.tasks.filter((t) => ["accepted", "in_progress", "returned", "submitted"].includes(t.status));
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {stats.map(([label, value, target, Icon]) => (
          <button key={label} type="button" onClick={() => setTab(target)} className="rounded-2xl border border-gray-100 bg-white p-4 text-left shadow-sm transition hover:shadow-md">
            <Icon className="h-5 w-5 text-primary" aria-hidden="true" />
            <p className="mt-3 text-2xl font-bold text-gray-800">{bnNumber(value)}</p>
            <p className="text-sm text-gray-500">{label}</p>
          </button>
        ))}
      </div>
      <Card>
        <h2 className="text-lg font-bold text-gray-800">ব্যক্তিগত প্রোফাইল</h2>
        <dl className="mt-4 grid gap-4 sm:grid-cols-2">
          {[
            [FiUser, "সদস্যের নাম", m.fullName],
            [FiClipboard, "ক্রমিক নম্বর", bnNumber(m.serialNo)],
            [FiUser, "পিতার নাম", m.fatherName],
            [FiPhone, "মোবাইল নম্বর", m.mobile],
            [FiAtSign, "Username", `@${m.username}`],
            [FiMapPin, "এলাকা", m.area],
            [FiMapPin, "ঠিকানা", m.address || "—"],
            [FiClipboard, "পদবি", m.designation || "এখনও নির্ধারিত হয়নি"],
            [FiUsers, "কমিটি", m.committee || "—"],
            [FiCalendar, "মেয়াদ", m.termLabel || "—"],
            [FiCalendar, "সদস্যপদ শুরু", formatDate(m.memberSince)],
            [FiClock, "সর্বশেষ লগইন", formatDate(m.lastLoginAt, true) || "—"],
          ].map(([Icon, label, value]) => (
            <div key={label} className="flex gap-3 rounded-xl bg-gray-50 p-3">
              <Icon className="mt-0.5 shrink-0 text-gray-400" aria-hidden="true" />
              <div><dt className="text-xs text-gray-500">{label}</dt><dd className="font-semibold text-gray-800">{value}</dd></div>
            </div>
          ))}
        </dl>
        <p className="mt-4 text-xs text-gray-500">প্রোফাইলের তথ্য বা ছবি পরিবর্তনের প্রয়োজন হলে অ্যাডমিনকে জানান।</p>
      </Card>
      <div className="grid gap-6 xl:grid-cols-2">
        <Card>
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold text-gray-800">অ্যাডমিনের নির্দেশনা ও ঘোষণা</h2>
            <button type="button" onClick={() => setTab("messages")} className="text-sm font-semibold text-primary hover:underline">সব দেখুন</button>
          </div>
          {instructions.length ? (
            <ul className="mt-3 space-y-3">
              {instructions.map((x) => (
                <li key={x.id} className={`rounded-xl p-3 ${x.important ? "bg-amber-50" : "bg-gray-50"}`}>
                  <div className="flex flex-wrap items-center gap-2"><KindChip kind={x.kind} /><span className="text-xs text-gray-500">{formatDate(x.created_at, true)}</span>{!x.read_at ? <span className="h-2 w-2 rounded-full bg-rose-500" aria-label="অপঠিত" /> : null}</div>
                  {x.subject ? <p className="mt-1 font-semibold text-gray-800">{x.subject}</p> : null}
                  <p className="line-clamp-2 text-sm text-gray-700">{x.body}</p>
                </li>
              ))}
            </ul>
          ) : <p className="mt-3 text-sm text-gray-500">এখনও কোনো নির্দেশনা নেই।</p>}
        </Card>
        <Card>
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold text-gray-800">চলমান দায়িত্ব</h2>
            <button type="button" onClick={() => setTab("tasks")} className="text-sm font-semibold text-primary hover:underline">সব কাজ</button>
          </div>
          {active.length ? (
            <ul className="mt-3 space-y-3">
              {active.slice(0, 4).map((a) => (
                <li key={a.id}>
                  <div className="flex items-center justify-between gap-2"><p className="truncate font-semibold text-gray-800">{a.task?.title}</p><Badge map={TASK_STATUS} value={a.status} /></div>
                  <div className="mt-1.5 h-1.5 rounded-full bg-gray-100"><div className="h-1.5 rounded-full bg-primary" style={{ width: `${a.progress}%` }} /></div>
                  {a.task?.due_date ? <p className="mt-1 text-xs text-gray-500">শেষ তারিখ: {formatDate(a.task.due_date)}</p> : null}
                </li>
              ))}
            </ul>
          ) : <p className="mt-3 text-sm text-gray-500">এই মুহূর্তে কোনো চলমান কাজ নেই।</p>}
        </Card>
      </div>
      <Card>
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold text-gray-800">সাম্প্রতিক নোটিশ</h2>
          <button type="button" onClick={() => setTab("notices")} className="text-sm font-semibold text-primary hover:underline">সব দেখুন</button>
        </div>
        {latest.length ? (
          <ul className="mt-3 divide-y divide-gray-100">
            {latest.map((n) => (
              <li key={n.id} className="py-3">
                <p className="font-semibold text-gray-800">{n.title}</p>
                <p className="text-xs text-gray-500">{NOTICE_CATEGORY[n.category]} · {formatDate(n.created_at)}</p>
              </li>
            ))}
          </ul>
        ) : <p className="mt-3 text-sm text-gray-500">এখনও কোনো নোটিশ নেই।</p>}
      </Card>
    </div>
  );
}

function Notices({ notices }) {
  return (
    <div>
      <SectionTitle title="নোটিশ বোর্ড" text="অ্যাডমিনের নোটিশ, ফাউন্ডেশনের ঘোষণা, নির্দেশনা ও সভার তথ্য" />
      {notices.length ? (
        <ul className="space-y-4">
          {notices.map((n) => (
            <li key={n.id}>
              <Card className={n.pinned ? "border-primary/40 ring-1 ring-primary/20" : ""}>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full bg-primary px-2.5 py-1 text-xs font-semibold text-white">{NOTICE_CATEGORY[n.category]}</span>
                  {n.pinned ? <span className="rounded-full bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-800">গুরুত্বপূর্ণ</span> : null}
                  <span className="text-xs text-gray-500">{formatDate(n.created_at, true)}</span>
                </div>
                <h3 className="mt-3 text-lg font-bold text-gray-800">{n.title}</h3>
                {n.category === "meeting" && (n.meeting_at || n.meeting_place) ? (
                  <p className="mt-2 rounded-xl bg-sky-50 px-3 py-2 text-sm text-sky-900">
                    সভার সময়: {n.meeting_at ? formatDate(n.meeting_at, true) : "পরে জানানো হবে"}{n.meeting_place ? ` · স্থান: ${n.meeting_place}` : ""}
                  </p>
                ) : null}
                <p className="mt-2 whitespace-pre-line text-gray-700">{n.body}</p>
              </Card>
            </li>
          ))}
        </ul>
      ) : <EmptyState icon={FiBell} title="এখনও কোনো নোটিশ প্রকাশ করা হয়নি" />}
    </div>
  );
}

function Advice({ data, act, busy }) {
  const [drafts, setDrafts] = useState({});
  const [own, setOwn] = useState({ kind: "proposal", title: "", body: "" });
  const responsesByRequest = useMemo(() => {
    const map = new Map();
    for (const r of data.myResponses) if (r.request_id) map.set(r.request_id, [...(map.get(r.request_id) || []), r]);
    return map;
  }, [data.myResponses]);
  return (
    <div className="space-y-6">
      <SectionTitle title="পরামর্শ ও মতামত" text="অ্যাডমিনের আহ্বানে পরামর্শ দিন, অথবা নিজে থেকে প্রস্তাব পাঠান" />
      {data.adviceRequests.length ? data.adviceRequests.map((r) => {
        const draft = drafts[r.id] || { kind: "advice", body: "" };
        const mine = responsesByRequest.get(r.id) || [];
        return (
          <Card key={r.id}>
            <div className="flex flex-wrap items-center gap-2">
              <Badge map={REVIEW_STATUS} value={r.status} />
              {r.deadline ? <span className="text-xs text-gray-500">শেষ তারিখ: {formatDate(r.deadline)}</span> : null}
            </div>
            <h3 className="mt-2 text-lg font-bold text-gray-800">{r.title}</h3>
            <p className="mt-1 whitespace-pre-line text-gray-700">{r.description}</p>
            {mine.length ? <p className="mt-3 text-sm font-semibold text-emerald-700">আপনি এই বিষয়ে {bnNumber(mine.length)}টি মতামত দিয়েছেন।</p> : null}
            {r.status === "open" ? (
              <form className="mt-4 space-y-3" onSubmit={(e) => { e.preventDefault(); act({ op: "submit-advice", requestId: r.id, kind: draft.kind, body: draft.body }, { reset: () => setDrafts({ ...drafts, [r.id]: { kind: "advice", body: "" } }) }); }}>
                <select value={draft.kind} onChange={(e) => setDrafts({ ...drafts, [r.id]: { ...draft, kind: e.target.value } })} className={inputClass} aria-label="ধরন">
                  {Object.entries(ADVICE_KIND).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
                <textarea rows="3" value={draft.body} onChange={(e) => setDrafts({ ...drafts, [r.id]: { ...draft, body: e.target.value } })} required placeholder="আপনার মতামত লিখুন" className={inputClass} aria-label="মতামত" />
                <button type="submit" disabled={busy} className={primaryButton}><FiSend aria-hidden="true" /> জমা দিন</button>
              </form>
            ) : null}
          </Card>
        );
      }) : <EmptyState icon={FiMessageSquare} title="এখন কোনো পরামর্শ আহ্বান নেই" />}

      <Card>
        <h3 className="text-lg font-bold text-gray-800">নিজে থেকে প্রস্তাব বা মতামত পাঠান</h3>
        <form className="mt-3 space-y-3" onSubmit={(e) => { e.preventDefault(); act({ op: "submit-advice", ...own }, { reset: () => setOwn({ kind: "proposal", title: "", body: "" }) }); }}>
          <div className="grid gap-3 sm:grid-cols-[180px_1fr]">
            <select value={own.kind} onChange={(e) => setOwn({ ...own, kind: e.target.value })} className={inputClass} aria-label="ধরন">
              {Object.entries(ADVICE_KIND).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
            <input value={own.title} onChange={(e) => setOwn({ ...own, title: e.target.value })} placeholder="বিষয় (ঐচ্ছিক)" className={inputClass} aria-label="বিষয়" />
          </div>
          <textarea rows="4" value={own.body} onChange={(e) => setOwn({ ...own, body: e.target.value })} required placeholder="বিস্তারিত লিখুন" className={inputClass} aria-label="বিস্তারিত" />
          <button type="submit" disabled={busy} className={primaryButton}><FiSend aria-hidden="true" /> পাঠান</button>
        </form>
      </Card>

      <Card>
        <h3 className="text-lg font-bold text-gray-800">আমার আগের পরামর্শ ও অবস্থা</h3>
        {data.myResponses.length ? (
          <ul className="mt-3 divide-y divide-gray-100">
            {data.myResponses.map((r) => (
              <li key={r.id} className="py-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-semibold text-gray-500">{ADVICE_KIND[r.kind]}</span>
                  <Badge map={REVIEW_STATUS} value={r.status} />
                  <span className="text-xs text-gray-400">{formatDate(r.created_at)}</span>
                </div>
                {r.title ? <p className="mt-1 font-semibold text-gray-800">{r.title}</p> : null}
                <p className="mt-1 whitespace-pre-line text-sm text-gray-700">{r.body}</p>
                {r.admin_note ? <p className="mt-2 rounded-lg bg-gray-50 px-3 py-2 text-sm text-gray-700"><span className="font-semibold">অ্যাডমিনের মন্তব্য:</span> {r.admin_note}</p> : null}
              </li>
            ))}
          </ul>
        ) : <p className="mt-3 text-sm text-gray-500">এখনও কোনো পরামর্শ পাঠাননি।</p>}
      </Card>
    </div>
  );
}

function TaskCard({ assignment, act, busy }) {
  const task = assignment.task || {};
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ progress: assignment.progress || 0, note: "", complete: false });
  const [files, setFiles] = useState([]);
  const canUpdate = ["accepted", "in_progress", "returned"].includes(assignment.status);
  const [declining, setDeclining] = useState(false);
  const [reason, setReason] = useState("");
  return (
    <Card>
      <div className="flex flex-wrap items-center gap-2">
        <Badge map={TASK_STATUS} value={assignment.status} />
        <span className="rounded-full bg-gray-100 px-2.5 py-1 text-xs font-semibold text-gray-700">অগ্রাধিকার: {PRIORITY[task.priority] || "সাধারণ"}</span>
        {task.due_date ? <span className="text-xs text-gray-500">শেষ তারিখ: {formatDate(task.due_date)}</span> : null}
      </div>
      <h3 className="mt-2 text-lg font-bold text-gray-800">{task.title}</h3>
      {task.description ? <p className="mt-1 whitespace-pre-line text-gray-700">{task.description}</p> : null}
      <div className="mt-4">
        <div className="flex justify-between text-xs text-gray-500"><span>অগ্রগতি</span><span>{bnNumber(assignment.progress)}%</span></div>
        <div className="mt-1 h-2 rounded-full bg-gray-100"><div className="h-2 rounded-full bg-primary" style={{ width: `${assignment.progress}%` }} /></div>
      </div>
      {assignment.admin_note ? <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900"><span className="font-semibold">অ্যাডমিনের মন্তব্য:</span> {assignment.admin_note}</p> : null}
      <div className="mt-4 flex flex-wrap gap-2">
        {assignment.status === "assigned" ? <button type="button" disabled={busy} onClick={() => act({ op: "task-accept", assignmentId: assignment.id })} className={primaryButton}>কাজটি গ্রহণ করুন</button> : null}
        {assignment.status === "assigned" ? <button type="button" disabled={busy} onClick={() => setDeclining((d) => !d)} className={`${secondaryButton} text-rose-700`}><FiXCircle aria-hidden="true" /> প্রত্যাখ্যান</button> : null}
        {canUpdate ? <button type="button" onClick={() => setOpen((o) => !o)} className={secondaryButton}>{open ? "ফর্ম বন্ধ করুন" : "অগ্রগতি / রিপোর্ট দিন"}</button> : null}
      </div>
      {declining && assignment.status === "assigned" ? (
        <form className="mt-4 space-y-3 rounded-xl bg-rose-50 p-4" onSubmit={async (e) => { e.preventDefault(); if (await act({ op: "task-decline", assignmentId: assignment.id, reason })) setDeclining(false); }}>
          <label className={labelClass}>কেন কাজটি নিতে পারছেন না? (অ্যাডমিন দেখবেন)
            <textarea rows="2" value={reason} onChange={(e) => setReason(e.target.value)} required className={inputClass} />
          </label>
          <div className="flex gap-2">
            <button type="submit" disabled={busy} className={`${primaryButton} bg-rose-600`}>প্রত্যাখ্যান নিশ্চিত করুন</button>
            <button type="button" onClick={() => setDeclining(false)} className={secondaryButton}>বাতিল</button>
          </div>
        </form>
      ) : null}
      {assignment.status === "declined" && assignment.decline_reason ? <p className="mt-3 rounded-lg bg-gray-50 px-3 py-2 text-sm text-gray-700"><span className="font-semibold">প্রত্যাখ্যানের কারণ:</span> {assignment.decline_reason}</p> : null}
      {open && canUpdate ? (
        <form className="mt-4 space-y-3 rounded-xl bg-gray-50 p-4" onSubmit={async (e) => {
          e.preventDefault();
          const ok = await act({ op: "task-update", assignmentId: assignment.id, progress: Number(form.progress), note: form.note, complete: form.complete, attachments: files });
          if (ok) { setFiles([]); setForm({ ...form, note: "", complete: false }); setOpen(false); }
        }}>
          {!form.complete ? (
            <label className={labelClass}>অগ্রগতি: {bnNumber(form.progress)}%
              <input type="range" min="0" max="100" step="5" value={form.progress} onChange={(e) => setForm({ ...form, progress: e.target.value })} className="range range-primary range-sm mt-2" />
            </label>
          ) : null}
          <label className={labelClass}>{form.complete ? "কাজ সম্পন্নের রিপোর্ট" : "অগ্রগতির বিবরণ"}
            <textarea rows="3" value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} className={inputClass} required={form.complete || !files.length} />
          </label>
          <FilePicker files={files} setFiles={setFiles} id={`task-files-${assignment.id}`} />
          <label className="flex items-center gap-2 text-sm font-semibold text-gray-700">
            <input type="checkbox" checked={form.complete} onChange={(e) => setForm({ ...form, complete: e.target.checked })} className="checkbox checkbox-sm checkbox-primary" />
            কাজটি সম্পন্ন হয়েছে — চূড়ান্ত রিপোর্ট হিসেবে জমা দিন
          </label>
          <button type="submit" disabled={busy} className={primaryButton}><FiSend aria-hidden="true" /> {busy ? "জমা হচ্ছে…" : "জমা দিন"}</button>
        </form>
      ) : null}
      {assignment.updates?.length ? (
        <details className="mt-4">
          <summary className="cursor-pointer text-sm font-semibold text-primary">কাজের ইতিহাস ({bnNumber(assignment.updates.length)})</summary>
          <ol className="mt-3 space-y-3 border-l-2 border-gray-100 pl-4">
            {assignment.updates.map((u) => (
              <li key={u.id}>
                <p className="text-xs text-gray-500">{u.author_type === "admin" ? "অ্যাডমিন" : u.author_label} · {formatDate(u.created_at, true)}{u.progress != null ? ` · ${bnNumber(u.progress)}%` : ""}</p>
                {u.note ? <p className="whitespace-pre-line text-sm text-gray-700">{u.note}</p> : null}
                <Attachments files={u.attachments} />
              </li>
            ))}
          </ol>
        </details>
      ) : null}
    </Card>
  );
}

function Tasks({ tasks, act, busy }) {
  return (
    <div>
      <SectionTitle title="আমার কাজ" text="অ্যাডমিনের দেওয়া কাজ গ্রহণ বা প্রত্যাখ্যান করুন, অগ্রগতি জানান এবং প্রমাণসহ রিপোর্ট দিন" />
      {tasks.length ? <div className="space-y-4">{tasks.map((a) => <TaskCard key={a.id} assignment={a} act={act} busy={busy} />)}</div>
        : <EmptyState icon={FiCheckSquare} title="এখনও কোনো কাজ দেওয়া হয়নি" />}
    </div>
  );
}

function Reports({ reports, act, busy }) {
  const [form, setForm] = useState({ title: "", activityDate: "", body: "" });
  const [files, setFiles] = useState([]);
  return (
    <div className="space-y-6">
      <SectionTitle title="কার্যক্রমের রিপোর্ট" text="ফাউন্ডেশনের কার্যক্রমের রিপোর্ট অ্যাডমিনের কাছে জমা দিন" />
      <Card>
        <form className="space-y-3" onSubmit={async (e) => {
          e.preventDefault();
          const ok = await act({ op: "submit-report", ...form, attachments: files });
          if (ok) { setForm({ title: "", activityDate: "", body: "" }); setFiles([]); }
        }}>
          <div className="grid gap-3 sm:grid-cols-[1fr_200px]">
            <label className={labelClass}>রিপোর্টের শিরোনাম<input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} required className={inputClass} /></label>
            <label className={labelClass}>কার্যক্রমের তারিখ<input type="date" value={form.activityDate} onChange={(e) => setForm({ ...form, activityDate: e.target.value })} className={inputClass} /></label>
          </div>
          <label className={labelClass}>বিস্তারিত বিবরণ<textarea rows="5" value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} required className={inputClass} /></label>
          <FilePicker files={files} setFiles={setFiles} id="report-files" />
          <button type="submit" disabled={busy} className={primaryButton}><FiSend aria-hidden="true" /> {busy ? "জমা হচ্ছে…" : "রিপোর্ট জমা দিন"}</button>
        </form>
      </Card>
      <Card>
        <h3 className="text-lg font-bold text-gray-800">আমার জমা দেওয়া রিপোর্ট</h3>
        {reports.length ? (
          <ul className="mt-3 divide-y divide-gray-100">
            {reports.map((r) => (
              <li key={r.id} className="py-3">
                <div className="flex flex-wrap items-center gap-2"><Badge map={REVIEW_STATUS} value={r.status} /><span className="text-xs text-gray-500">{formatDate(r.created_at)}{r.activity_date ? ` · কার্যক্রম: ${formatDate(r.activity_date)}` : ""}</span></div>
                <p className="mt-1 font-semibold text-gray-800">{r.title}</p>
                <p className="mt-1 whitespace-pre-line text-sm text-gray-700">{r.body}</p>
                <Attachments files={r.attachments} />
                {r.admin_note ? <p className="mt-2 rounded-lg bg-gray-50 px-3 py-2 text-sm text-gray-700"><span className="font-semibold">অ্যাডমিনের মন্তব্য:</span> {r.admin_note}</p> : null}
              </li>
            ))}
          </ul>
        ) : <p className="mt-3 text-sm text-gray-500">এখনও কোনো রিপোর্ট জমা দেননি।</p>}
      </Card>
    </div>
  );
}

function Messages({ messages, tasks, act, busy }) {
  const [form, setForm] = useState({ body: "", taskId: "", important: false, kind: "general", subject: "" });
  return (
    <div>
      <SectionTitle title="অ্যাডমিনের সঙ্গে যোগাযোগ" text="নোটিফিকেশন, নির্দেশনা, পরামর্শ, অভিযোগ ও কাজ সম্পর্কিত আলোচনা" />
      <Card>
        <div className="max-h-[480px] space-y-3 overflow-y-auto pr-1">
          {messages.length ? messages.map((m) => {
            const mine = m.sender_type === "member";
            const task = tasks.find((t) => t.task_id === m.task_id)?.task;
            return (
              <div key={m.id} className={`flex ${mine ? "justify-end" : "justify-start"}`}>
                <div className={`max-w-[85%] rounded-2xl px-4 py-3 ${mine ? "bg-primary text-white" : "bg-gray-100 text-gray-800"} ${m.important ? "ring-2 ring-amber-400" : ""}`}>
                  <p className={`text-xs ${mine ? "text-white/80" : "text-gray-500"}`}>{mine ? "আপনি" : "অ্যাডমিন"} · {formatDate(m.created_at, true)}{m.important ? " · গুরুত্বপূর্ণ" : ""} {m.kind && m.kind !== "general" && m.kind !== "personal" ? <KindChip kind={m.kind} /> : null}</p>
                  {m.subject ? <p className="mt-1 font-semibold">{m.subject}</p> : null}
                  {task ? <p className={`mt-1 text-xs ${mine ? "text-white/80" : "text-gray-500"}`}>কাজ: {task.title}</p> : null}
                  <p className="mt-1 whitespace-pre-line text-sm">{m.body}</p>
                </div>
              </div>
            );
          }) : <p className="py-6 text-center text-sm text-gray-500">এখনও কোনো বার্তা নেই। নিচে লিখে অ্যাডমিনকে বার্তা পাঠান।</p>}
        </div>
        <form className="mt-4 space-y-3 border-t border-gray-100 pt-4" onSubmit={(e) => { e.preventDefault(); act({ op: "send-message", ...form }, { reset: () => setForm({ body: "", taskId: "", important: false, kind: "general", subject: "" }) }); }}>
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="বার্তার ধরন">
            {["general", "suggestion", "complaint"].map((k) => (
              <button key={k} type="button" role="radio" aria-checked={form.kind === k} onClick={() => setForm({ ...form, kind: k })} className={`rounded-full px-3.5 py-1.5 text-sm font-semibold ${form.kind === k ? "bg-primary text-white" : "bg-gray-100 text-gray-700 hover:bg-gray-200"}`}>{MESSAGE_KIND[k]}</button>
            ))}
          </div>
          {form.kind !== "general" ? <input value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} placeholder="বিষয়" className={inputClass} aria-label="বিষয়" /> : null}
          {tasks.length ? (
            <select value={form.taskId} onChange={(e) => setForm({ ...form, taskId: e.target.value })} className={inputClass} aria-label="সংশ্লিষ্ট কাজ">
              <option value="">সাধারণ বার্তা</option>
              {tasks.map((t) => <option key={t.id} value={t.task_id}>কাজ: {t.task?.title}</option>)}
            </select>
          ) : null}
          <textarea rows="3" value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} required placeholder="বার্তা লিখুন" className={inputClass} aria-label="বার্তা" />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="flex items-center gap-2 text-sm text-gray-700"><input type="checkbox" checked={form.important} onChange={(e) => setForm({ ...form, important: e.target.checked })} className="checkbox checkbox-sm checkbox-primary" /> গুরুত্বপূর্ণ</label>
            <button type="submit" disabled={busy} className={primaryButton}><FiSend aria-hidden="true" /> পাঠান</button>
          </div>
        </form>
      </Card>
    </div>
  );
}

function Finance({ requests, act, busy }) {
  const [form, setForm] = useState({ title: "", amount: "", purpose: "" });
  return (
    <div className="space-y-6">
      <SectionTitle title="আর্থিক প্রস্তাব" text="প্রস্তাব জমা দেওয়া যাবে; অন্তত দুইজন অ্যাডমিনের অনুমোদন ছাড়া কোনো অর্থ ব্যয় বা উত্তোলন কার্যকর হবে না।" />
      <Card>
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); act({ op: "finance-propose", ...form, amount: Number(form.amount) }, { reset: () => setForm({ title: "", amount: "", purpose: "" }) }); }}>
          <div className="grid gap-3 sm:grid-cols-[1fr_200px]">
            <label className={labelClass}>শিরোনাম<input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} required className={inputClass} /></label>
            <label className={labelClass}>পরিমাণ (টাকা)<input type="number" min="1" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} required className={inputClass} /></label>
          </div>
          <label className={labelClass}>উদ্দেশ্য ও বিবরণ<textarea rows="3" value={form.purpose} onChange={(e) => setForm({ ...form, purpose: e.target.value })} className={inputClass} /></label>
          <button type="submit" disabled={busy} className={primaryButton}>প্রস্তাব জমা দিন</button>
        </form>
      </Card>
      <Card>
        <h3 className="text-lg font-bold text-gray-800">আমার প্রস্তাব</h3>
        {requests.length ? (
          <ul className="mt-3 divide-y divide-gray-100">
            {requests.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                <div><p className="font-semibold text-gray-800">{r.title}</p><p className="text-xs text-gray-500">৳{bnNumber(r.amount)} · {formatDate(r.created_at)}</p></div>
                <Badge map={REVIEW_STATUS} value={r.status} />
              </li>
            ))}
          </ul>
        ) : <p className="mt-3 text-sm text-gray-500">এখনও কোনো প্রস্তাব নেই।</p>}
      </Card>
    </div>
  );
}

function Security({ act, busy, member }) {
  const [form, setForm] = useState({ currentPassword: "", newPassword: "", confirmPassword: "" });
  return (
    <div>
      <SectionTitle title="পাসওয়ার্ড পরিবর্তন" text="পাসওয়ার্ড পরিবর্তনের পর অন্য সব ডিভাইস থেকে স্বয়ংক্রিয়ভাবে লগআউট হবে।" />
      <Card className="max-w-lg">
        <p className="mb-4 text-sm text-gray-600">Username: <span className="font-mono font-semibold text-gray-800">@{member.username}</span>{member.passwordChangedAt ? ` · সর্বশেষ পরিবর্তন: ${formatDate(member.passwordChangedAt, true)}` : ""}</p>
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); act({ op: "change-password", ...form }, { reset: () => setForm({ currentPassword: "", newPassword: "", confirmPassword: "" }) }); }}>
          <label className={labelClass}>বর্তমান পাসওয়ার্ড<input type="password" autoComplete="current-password" value={form.currentPassword} onChange={(e) => setForm({ ...form, currentPassword: e.target.value })} required className={inputClass} /></label>
          <label className={labelClass}>নতুন পাসওয়ার্ড<input type="password" autoComplete="new-password" value={form.newPassword} onChange={(e) => setForm({ ...form, newPassword: e.target.value })} required className={inputClass} /><span className="mt-1 block text-xs font-normal text-gray-500">কমপক্ষে ৮ অক্ষর, অন্তত একটি অক্ষর ও একটি সংখ্যা।</span></label>
          <label className={labelClass}>নতুন পাসওয়ার্ড আবার লিখুন<input type="password" autoComplete="new-password" value={form.confirmPassword} onChange={(e) => setForm({ ...form, confirmPassword: e.target.value })} required className={inputClass} /></label>
          <button type="submit" disabled={busy} className={primaryButton}><FiLock aria-hidden="true" /> পরিবর্তন করুন</button>
        </form>
      </Card>
    </div>
  );
}

export default ExecutiveDashboard;

function History({ data }) {
  const events = [];
  for (const a of data.tasks) {
    for (const u of a.updates || []) events.push({ at: u.created_at, icon: FiCheckSquare, title: u.author_type === "admin" ? `অ্যাডমিনের মন্তব্য — ${a.task?.title}` : `অগ্রগতি — ${a.task?.title}`, text: u.note, extra: u.progress != null ? `${bnNumber(u.progress)}%` : "", files: u.attachments });
    if (a.status === "completed") events.push({ at: a.completed_at || a.updated_at, icon: FiCheckSquare, title: `কাজ সম্পন্ন — ${a.task?.title}`, text: "" });
    if (a.status === "declined") events.push({ at: a.updated_at, icon: FiXCircle, title: `কাজ প্রত্যাখ্যান — ${a.task?.title}`, text: a.decline_reason });
  }
  for (const r of data.reports) events.push({ at: r.created_at, icon: FiFileText, title: `রিপোর্ট জমা — ${r.title}`, text: r.body, extra: REVIEW_STATUS[r.status]?.label, files: r.attachments });
  for (const r of data.myResponses || []) events.push({ at: r.created_at, icon: FiMessageSquare, title: `${ADVICE_KIND[r.kind] || "মতামত"} জমা${r.title ? ` — ${r.title}` : ""}`, text: r.body, extra: REVIEW_STATUS[r.status]?.label });
  for (const m of data.messages.filter((x) => x.sender_type === "member")) events.push({ at: m.created_at, icon: FiMessageCircle, title: `${MESSAGE_KIND[m.kind] || "বার্তা"} পাঠানো`, text: m.body });
  events.sort((a, b) => String(b.at).localeCompare(String(a.at)));
  return (
    <div>
      <SectionTitle title="আমার কার্যক্রমের ইতিহাস" text="আপনার কাজ, রিপোর্ট, মতামত ও বার্তার পূর্ণ ইতিহাস" />
      {events.length ? (
        <Card>
          <ol className="relative space-y-5 border-l-2 border-gray-100 pl-6">
            {events.map((e, i) => (
              <li key={`${e.at}-${i}`} className="relative">
                <span className="absolute -left-[34px] flex h-6 w-6 items-center justify-center rounded-full bg-primary text-white"><e.icon className="h-3 w-3" aria-hidden="true" /></span>
                <p className="text-xs text-gray-500">{formatDate(e.at, true)}{e.extra ? ` · ${e.extra}` : ""}</p>
                <p className="font-semibold text-gray-800">{e.title}</p>
                {e.text ? <p className="line-clamp-3 whitespace-pre-line text-sm text-gray-700">{e.text}</p> : null}
                <Attachments files={e.files} />
              </li>
            ))}
          </ol>
        </Card>
      ) : <EmptyState icon={FiClock} title="এখনও কোনো কার্যক্রম নেই" text="কাজের অগ্রগতি, রিপোর্ট বা মতামত জমা দিলে এখানে দেখা যাবে।" />}
    </div>
  );
}
