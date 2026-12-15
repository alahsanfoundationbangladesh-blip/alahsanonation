/* eslint-disable react/prop-types */
import { useMemo, useState } from "react";
import toast from "react-hot-toast";
import { Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { FiAlertCircle, FiCheckCircle, FiClock, FiDownload, FiFileText, FiPrinter, FiUserCheck, FiUserPlus, FiUsers, FiUserX, FiXCircle } from "react-icons/fi";
import { computeExecutiveStats } from "./executiveStats";
import { downloadPdf, printPdf } from "./pdfEngine";
import { pdfFileName } from "./memberDocs";
import { MEMBER_STATUS, TASK_STATUS, bnNumber, formatDate, secondaryButton } from "./ui";

const COLORS = { active: "#10b981", inactive: "#9ca3af", suspended: "#f43f5e" };
const TASK_COLORS = { assigned: "#60a5fa", accepted: "#38bdf8", in_progress: "#4A90E2", submitted: "#a78bfa", returned: "#f59e0b", completed: "#10b981", declined: "#9ca3af" };
const monthLabel = (key) => new Date(`${key}-01T00:00:00Z`).toLocaleDateString("bn-BD", { month: "short", year: "2-digit" });

function Stat({ icon: Icon, label, value, tone = "text-primary bg-primary/10" }) {
  return (
    <div className="rounded-2xl border border-gray-100 bg-white p-4 shadow-sm">
      <span className={`inline-flex h-10 w-10 items-center justify-center rounded-xl ${tone}`}><Icon aria-hidden="true" /></span>
      <p className="mt-3 text-2xl font-bold text-gray-800">{bnNumber(value)}</p>
      <p className="text-sm text-gray-500">{label}</p>
    </div>
  );
}

function Panel({ title, children }) {
  return <section className="rounded-2xl border border-gray-100 bg-white p-4 shadow-sm"><h3 className="font-bold text-gray-800">{title}</h3><div className="mt-3">{children}</div></section>;
}

export default function AdminAnalytics({ data, siteName, logo }) {
  const stats = useMemo(() => computeExecutiveStats(data), [data]);
  const [busy, setBusy] = useState("");
  const t = stats.totals;

  const statusData = Object.entries(MEMBER_STATUS).map(([k, v]) => ({ key: k, name: v.label, value: t[k] || 0 })).filter((d) => d.value);
  const taskData = Object.entries(TASK_STATUS).map(([k, v]) => ({ key: k, name: v.label, value: stats.taskStatus[k] || 0 }));
  const monthly = stats.monthly.map((m) => ({ ...m, label: monthLabel(m.key) }));
  const top = [...stats.perMember].sort((a, b) => b.completed - a.completed || b.reports - a.reports).slice(0, 10);

  const summaryRows = [
    ["মোট নির্বাহী সদস্য", t.members], ["সক্রিয় সদস্য", t.active], ["নিষ্ক্রিয় সদস্য", t.inactive], ["স্থগিত সদস্য", t.suspended], ["নতুন সদস্য (৩০ দিন)", t.newMembers],
    ["দায়িত্বপ্রাপ্ত সদস্য", t.assignedMembers], ["মোট কাজ", t.tasks], ["সম্পন্ন কাজ", t.completed], ["চলমান কাজ", t.ongoing], ["সময় পেরিয়ে যাওয়া কাজ", t.overdue], ["প্রত্যাখ্যাত কাজ", t.declined],
    ["জমা দেওয়া রিপোর্ট", t.reports], ["পর্যালোচনার অপেক্ষায় রিপোর্ট", t.reportsPending],
  ];

  const exportExcel = async () => {
    setBusy("excel");
    try {
      const { default: writeXlsxFile } = await import("write-excel-file");
      const head = (labels) => labels.map((value) => ({ value, fontWeight: "bold", backgroundColor: "#DCEBFB" }));
      const summary = [head(["বিষয়", "সংখ্যা"]), ...summaryRows.map(([k, v]) => [{ value: k }, { value: v, type: Number }])];
      const members = [
        head(["ক্রমিক", "নাম", "পদবি", "অবস্থা", "মোট কাজ", "চলমান", "সম্পন্ন", "প্রত্যাখ্যাত", "রিপোর্ট", "বার্তা", "সম্পন্নের হার %", "সর্বশেষ লগইন"]),
        ...stats.perMember.map((m) => [
          { value: m.serial, type: Number }, { value: m.name }, { value: m.designation }, { value: MEMBER_STATUS[m.status]?.label || m.status },
          { value: m.assigned, type: Number }, { value: m.ongoing, type: Number }, { value: m.completed, type: Number }, { value: m.declined, type: Number },
          { value: m.reports, type: Number }, { value: m.messages, type: Number }, m.completionRate == null ? null : { value: m.completionRate, type: Number },
          m.lastLogin ? { value: new Date(m.lastLogin), type: Date, format: "dd/mm/yyyy hh:mm" } : null,
        ]),
      ];
      const monthlySheet = [head(["মাস", "রিপোর্ট", "অগ্রগতি আপডেট", "সম্পন্ন কাজ", "সফল লগইন"]), ...stats.monthly.map((m) => [{ value: m.key }, { value: m.reports, type: Number }, { value: m.updates, type: Number }, { value: m.completed, type: Number }, { value: m.logins, type: Number }])];
      const activity = [head(["সময়", "কে", "কাজ", "বিস্তারিত"]), ...data.auditLog.map((r) => [{ value: new Date(r.created_at), type: Date, format: "dd/mm/yyyy hh:mm" }, { value: r.actor_label || r.actor_type }, { value: r.action }, { value: JSON.stringify(r.details || {}) }])];
      await writeXlsxFile([summary, members, monthlySheet, activity], {
        sheets: ["সারসংক্ষেপ", "সদস্যভিত্তিক", "মাসিক", "কার্যক্রম"],
        columns: [[{ width: 32 }, { width: 12 }], [{ width: 8 }, { width: 28 }, { width: 20 }, { width: 12 }, ...Array(7).fill({ width: 11 }), { width: 18 }], [{ width: 10 }, ...Array(4).fill({ width: 16 })], [{ width: 18 }, { width: 28 }, { width: 28 }, { width: 60 }]],
        fileName: `executive-report-${new Date().toISOString().slice(0, 10)}.xlsx`,
      });
      toast.success("Excel ফাইল ডাউনলোড হয়েছে।");
    } catch (err) {
      console.error(err);
      toast.error("Excel তৈরি করা যায়নি।");
    } finally {
      setBusy("");
    }
  };

  const pdfDoc = () => ({
    siteName, logo, title: "নির্বাহী সদস্য কার্যক্রম রিপোর্ট", subtitle: "", intro: "",
    summary: summaryRows.slice(0, 13).map(([k, v]) => [k, bnNumber(v)]),
    columns: [
      { key: "serial", label: "ক্রমিক", width: "46px", align: "center" }, { key: "name", label: "নাম", width: "26%", bold: true }, { key: "designation", label: "পদবি", width: "17%" },
      { key: "assigned", label: "কাজ", align: "center" }, { key: "completed", label: "সম্পন্ন", align: "center" }, { key: "ongoing", label: "চলমান", align: "center" },
      { key: "reports", label: "রিপোর্ট", align: "center" }, { key: "lastLogin", label: "সর্বশেষ লগইন", width: "15%" },
    ],
    rows: stats.perMember.map((m) => ({ serial: bnNumber(m.serial), name: m.name, designation: m.designation, assigned: bnNumber(m.assigned), completed: bnNumber(m.completed), ongoing: bnNumber(m.ongoing), reports: bnNumber(m.reports), lastLogin: formatDate(m.lastLogin) || "—" })),
    labels: { page: "পৃষ্ঠা", generated: "তৈরির তারিখ", empty: "কোনো সদস্য নেই।" },
    generatedAt: new Date().toLocaleDateString("bn-BD", { day: "numeric", month: "long", year: "numeric" }),
    formatNumber: bnNumber,
  });

  const exportPdf = async (kind) => {
    setBusy(kind);
    try {
      const doc = pdfDoc();
      if (kind === "print") await printPdf(doc); else await downloadPdf(doc, pdfFileName("executive-report"));
    } catch (err) {
      console.error(err);
      toast.error("PDF তৈরি করা যায়নি।");
    } finally {
      setBusy("");
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" disabled={Boolean(busy)} onClick={exportExcel} className={`${secondaryButton} text-sm`}><FiDownload aria-hidden="true" /> {busy === "excel" ? "তৈরি হচ্ছে…" : "Excel"}</button>
        <button type="button" disabled={Boolean(busy)} onClick={() => exportPdf("pdf")} className={`${secondaryButton} text-sm`}><FiFileText aria-hidden="true" /> {busy === "pdf" ? "তৈরি হচ্ছে…" : "PDF"}</button>
        <button type="button" disabled={Boolean(busy)} onClick={() => exportPdf("print")} className={`${secondaryButton} text-sm`}><FiPrinter aria-hidden="true" /> প্রিন্ট</button>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Stat icon={FiUsers} label="মোট নির্বাহী সদস্য" value={t.members} />
        <Stat icon={FiUserCheck} label="সক্রিয়" value={t.active} tone="text-emerald-700 bg-emerald-50" />
        <Stat icon={FiUserX} label="নিষ্ক্রিয় / স্থগিত" value={t.inactive + t.suspended} tone="text-gray-700 bg-gray-100" />
        <Stat icon={FiUserPlus} label="নতুন (৩০ দিন)" value={t.newMembers} tone="text-sky-700 bg-sky-50" />
        <Stat icon={FiClock} label="দায়িত্বপ্রাপ্ত সদস্য" value={t.assignedMembers} tone="text-indigo-700 bg-indigo-50" />
        <Stat icon={FiFileText} label="জমা দেওয়া রিপোর্ট" value={t.reports} tone="text-violet-700 bg-violet-50" />
        <Stat icon={FiCheckCircle} label="সম্পন্ন কাজ" value={t.completed} tone="text-emerald-700 bg-emerald-50" />
        <Stat icon={FiClock} label="চলমান কাজ" value={t.ongoing} tone="text-blue-700 bg-blue-50" />
        <Stat icon={FiAlertCircle} label="সময় পেরিয়েছে" value={t.overdue} tone="text-rose-700 bg-rose-50" />
        <Stat icon={FiXCircle} label="প্রত্যাখ্যাত কাজ" value={t.declined} tone="text-gray-700 bg-gray-100" />
        <Stat icon={FiFileText} label="রিপোর্ট পর্যালোচনা বাকি" value={t.reportsPending} tone="text-amber-700 bg-amber-50" />
        <Stat icon={FiCheckCircle} label="মোট কাজ" value={t.tasks} />
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_1.4fr]">
        <Panel title="সদস্যদের অবস্থা">
          {statusData.length ? (
            <div className="h-64">
              <ResponsiveContainer>
                <PieChart>
                  <Pie data={statusData} dataKey="value" nameKey="name" innerRadius={55} outerRadius={90} paddingAngle={2} label={({ value }) => bnNumber(value)}>
                    {statusData.map((d) => <Cell key={d.key} fill={COLORS[d.key]} />)}
                  </Pie>
                  <Tooltip formatter={(v) => bnNumber(v)} />
                  <Legend />
                </PieChart>
              </ResponsiveContainer>
            </div>
          ) : <p className="py-10 text-center text-sm text-gray-500">কোনো সদস্য নেই।</p>}
        </Panel>
        <Panel title="কাজের অবস্থা">
          <div className="h-64">
            <ResponsiveContainer>
              <BarChart data={taskData} margin={{ left: -20 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 11 }} interval={0} angle={-15} textAnchor="end" height={50} />
                <YAxis allowDecimals={false} tickFormatter={bnNumber} />
                <Tooltip formatter={(v) => bnNumber(v)} />
                <Bar dataKey="value" name="কাজ" radius={[6, 6, 0, 0]}>{taskData.map((d) => <Cell key={d.key} fill={TASK_COLORS[d.key]} />)}</Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Panel>
      </div>

      <Panel title="মাসিক কার্যক্রম (গত ৬ মাস)">
        <div className="h-72">
          <ResponsiveContainer>
            <LineChart data={monthly} margin={{ left: -20, right: 10 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="label" />
              <YAxis allowDecimals={false} tickFormatter={bnNumber} />
              <Tooltip formatter={(v) => bnNumber(v)} />
              <Legend />
              <Line type="monotone" dataKey="reports" name="রিপোর্ট" stroke="#8b5cf6" strokeWidth={2} />
              <Line type="monotone" dataKey="updates" name="অগ্রগতি আপডেট" stroke="#4A90E2" strokeWidth={2} />
              <Line type="monotone" dataKey="completed" name="সম্পন্ন কাজ" stroke="#10b981" strokeWidth={2} />
              <Line type="monotone" dataKey="logins" name="সফল লগইন" stroke="#f59e0b" strokeWidth={2} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </Panel>

      <Panel title="সদস্যভিত্তিক কার্যক্রম">
        <div className="overflow-x-auto">
          <table className="min-w-full text-left text-sm">
            <thead className="bg-gray-50 text-xs text-gray-500">
              <tr>{["ক্রমিক", "নাম", "অবস্থা", "কাজ", "চলমান", "সম্পন্ন", "রিপোর্ট", "সম্পন্নের হার", "সর্বশেষ লগইন"].map((h) => <th key={h} className="whitespace-nowrap px-3 py-2">{h}</th>)}</tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {stats.perMember.map((m) => (
                <tr key={m.id}>
                  <td className="px-3 py-2 text-gray-500">{bnNumber(m.serial)}</td>
                  <td className="px-3 py-2"><span className="font-semibold text-gray-800">{m.name}</span><br /><span className="text-xs text-gray-500">{m.designation}</span></td>
                  <td className="px-3 py-2 text-xs">{MEMBER_STATUS[m.status]?.label}</td>
                  <td className="px-3 py-2">{bnNumber(m.assigned)}</td>
                  <td className="px-3 py-2">{bnNumber(m.ongoing)}</td>
                  <td className="px-3 py-2">{bnNumber(m.completed)}</td>
                  <td className="px-3 py-2">{bnNumber(m.reports)}</td>
                  <td className="px-3 py-2">{m.completionRate == null ? "—" : (
                    <span className="flex items-center gap-2"><span className="h-1.5 w-16 overflow-hidden rounded-full bg-gray-100"><span className="block h-full bg-emerald-500" style={{ width: `${m.completionRate}%` }} /></span>{bnNumber(m.completionRate)}%</span>
                  )}</td>
                  <td className="whitespace-nowrap px-3 py-2 text-xs text-gray-500">{formatDate(m.lastLogin, true) || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {top.length && top[0].completed ? <p className="mt-3 text-xs text-gray-500">সবচেয়ে বেশি কাজ সম্পন্ন করেছেন: {top.filter((m) => m.completed).slice(0, 3).map((m) => `${m.name} (${bnNumber(m.completed)})`).join(", ")}</p> : null}
      </Panel>
    </div>
  );
}
