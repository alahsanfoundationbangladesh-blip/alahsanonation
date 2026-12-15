/* eslint-disable react/prop-types */
import { useMemo, useState } from "react";
import toast from "react-hot-toast";
import { FiDownload, FiFileText, FiPrinter } from "react-icons/fi";
import { downloadPdf, printPdf } from "./pdfEngine";
import { buildMemberDoc, pdfFileName } from "./memberDocs";
import { MemberAvatar, bnNumber, inputClass, labelClass, primaryButton, secondaryButton } from "./ui";

const MODES = [
  ["all", "সম্পূর্ণ সদস্য তালিকা"],
  ["designation", "নির্দিষ্ট পদবি অনুযায়ী"],
  ["selected", "নির্বাচিত সদস্য"],
  ["committee", "নির্দিষ্ট কমিটি / মেয়াদ"],
];

export default function AdminPdf({ data, siteName, logo }) {
  const [mode, setMode] = useState("all");
  const [lang, setLang] = useState("bn");
  const [designation, setDesignation] = useState("");
  const [committee, setCommittee] = useState("");
  const [term, setTerm] = useState("");
  const [selected, setSelected] = useState([]);
  const [statusScope, setStatusScope] = useState("active");
  const [includePhotos, setIncludePhotos] = useState(true);
  const [includeAddress, setIncludeAddress] = useState(true);
  const [title, setTitle] = useState("");
  const [progress, setProgress] = useState("");

  const uniq = (key) => [...new Set(data.members.map((m) => m[key]).filter(Boolean))].sort();
  const designations = useMemo(() => uniq("designation"), [data.members]); // eslint-disable-line react-hooks/exhaustive-deps
  const committees = useMemo(() => uniq("committee"), [data.members]); // eslint-disable-line react-hooks/exhaustive-deps
  const terms = useMemo(() => uniq("term_label"), [data.members]); // eslint-disable-line react-hooks/exhaustive-deps

  const pool = data.members.filter((m) => statusScope === "all" || m.status === "active");
  const members = pool.filter((m) => {
    if (mode === "designation") return designation && m.designation === designation;
    if (mode === "selected") return selected.includes(m.id);
    if (mode === "committee") return (!committee || m.committee === committee) && (!term || m.term_label === term) && (committee || term);
    return true;
  });
  const missingEnglish = lang === "en" ? members.filter((m) => !m.full_name_en).length : 0;

  const defaultTitle = () => {
    if (lang === "en") {
      if (mode === "designation" && designation) return `Executive Members — ${members[0]?.designation_en || designation}`;
      return "Executive Members";
    }
    if (mode === "designation" && designation) return `নির্বাহী সদস্য তালিকা — ${designation}`;
    if (mode === "committee" && committee) return `${committee} — নির্বাহী সদস্য তালিকা`;
    return "নির্বাহী সদস্য তালিকা";
  };

  const run = async (kind) => {
    if (!members.length) return toast.error("PDF-এ দেখানোর মতো কোনো সদস্য নির্বাচিত হয়নি।");
    const doc = buildMemberDoc({ members, lang, includePhotos, includeAddress, siteName, logo, title: title.trim() || defaultTitle(), committee: mode === "committee" ? committee : "", term: mode === "committee" ? term : "" });
    setProgress("প্রস্তুত হচ্ছে…");
    try {
      const onProgress = (i, n) => setProgress(`পৃষ্ঠা ${bnNumber(i)} / ${bnNumber(n)} তৈরি হচ্ছে…`);
      if (kind === "print") await printPdf(doc, onProgress);
      else await downloadPdf(doc, pdfFileName(doc.title), onProgress);
      toast.success(kind === "print" ? "প্রিন্ট উইন্ডো খোলা হয়েছে।" : "PDF ডাউনলোড হয়েছে।");
    } catch (err) {
      console.error(err);
      toast.error("PDF তৈরি করা যায়নি। আবার চেষ্টা করুন।");
    } finally {
      setProgress("");
    }
    return undefined;
  };

  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_320px]">
      <div className="space-y-5 rounded-2xl border border-gray-100 bg-white p-5">
        <div>
          <p className={labelClass}>কোন তালিকা</p>
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            {MODES.map(([id, label]) => (
              <button key={id} type="button" onClick={() => setMode(id)} aria-pressed={mode === id} className={`rounded-xl border px-4 py-3 text-left text-sm font-semibold ${mode === id ? "border-primary bg-primary/10 text-primary" : "border-gray-200 text-gray-700 hover:bg-gray-50"}`}>{label}</button>
            ))}
          </div>
        </div>

        {mode === "designation" ? (
          <label className={labelClass}>পদবি
            <select value={designation} onChange={(e) => setDesignation(e.target.value)} className={inputClass}>
              <option value="">পদবি নির্বাচন করুন</option>
              {designations.map((d) => <option key={d} value={d}>{d}</option>)}
            </select>
          </label>
        ) : null}

        {mode === "committee" ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <label className={labelClass}>কমিটি
              <select value={committee} onChange={(e) => setCommittee(e.target.value)} className={inputClass}>
                <option value="">যেকোনো</option>
                {committees.map((d) => <option key={d} value={d}>{d}</option>)}
              </select>
            </label>
            <label className={labelClass}>মেয়াদ
              <select value={term} onChange={(e) => setTerm(e.target.value)} className={inputClass}>
                <option value="">যেকোনো</option>
                {terms.map((d) => <option key={d} value={d}>{d}</option>)}
              </select>
            </label>
            {!committees.length && !terms.length ? <p className="text-xs text-amber-700 sm:col-span-2">এখনও কোনো সদস্যের কমিটি বা মেয়াদ দেওয়া হয়নি। “সদস্য” ট্যাবে সদস্যের তথ্য এডিট করে যোগ করুন।</p> : null}
          </div>
        ) : null}

        {mode === "selected" ? (
          <div>
            <div className="flex items-center justify-between">
              <p className={labelClass}>সদস্য নির্বাচন ({bnNumber(selected.length)})</p>
              <div className="flex gap-3 text-xs font-semibold">
                <button type="button" className="text-primary" onClick={() => setSelected(pool.map((m) => m.id))}>সব</button>
                <button type="button" className="text-gray-500" onClick={() => setSelected([])}>কোনোটি না</button>
              </div>
            </div>
            <div className="mt-2 max-h-72 overflow-y-auto rounded-xl border border-gray-200 p-1">
              {pool.map((m) => (
                <label key={m.id} className="flex items-center gap-3 rounded-lg px-2 py-1.5 hover:bg-gray-50">
                  <input type="checkbox" className="checkbox checkbox-sm checkbox-primary" checked={selected.includes(m.id)} onChange={() => setSelected((s) => (s.includes(m.id) ? s.filter((x) => x !== m.id) : [...s, m.id]))} />
                  <MemberAvatar member={m} size="h-8 w-8" text="text-xs" />
                  <span className="text-sm"><span className="font-semibold text-gray-800">{bnNumber(m.serial_no)}. {m.full_name}</span> <span className="text-gray-500">{m.designation}</span></span>
                </label>
              ))}
            </div>
          </div>
        ) : null}

        <div className="grid gap-3 sm:grid-cols-2">
          <label className={labelClass}>ভাষা
            <select value={lang} onChange={(e) => setLang(e.target.value)} className={inputClass}>
              <option value="bn">বাংলা</option>
              <option value="en">English</option>
            </select>
          </label>
          <label className={labelClass}>কাদের রাখবেন
            <select value={statusScope} onChange={(e) => setStatusScope(e.target.value)} className={inputClass}>
              <option value="active">শুধু সক্রিয় সদস্য</option>
              <option value="all">সব সদস্য (নিষ্ক্রিয়/স্থগিতসহ)</option>
            </select>
          </label>
        </div>
        <label className={labelClass}>শিরোনাম (ঐচ্ছিক)
          <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={defaultTitle()} className={inputClass} />
        </label>
        <div className="flex flex-wrap gap-5 text-sm text-gray-700">
          <label className="flex items-center gap-2"><input type="checkbox" className="checkbox checkbox-sm checkbox-primary" checked={includePhotos} onChange={(e) => setIncludePhotos(e.target.checked)} /> ছবি রাখুন</label>
          <label className="flex items-center gap-2"><input type="checkbox" className="checkbox checkbox-sm checkbox-primary" checked={includeAddress} onChange={(e) => setIncludeAddress(e.target.checked)} /> ঠিকানা রাখুন</label>
        </div>
        {missingEnglish ? <p className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900">{bnNumber(missingEnglish)} জন সদস্যের ইংরেজি নাম দেওয়া নেই; তাঁদের বাংলা নাম দেখানো হবে।</p> : null}
      </div>

      <aside className="space-y-4">
        <div className="rounded-2xl bg-primary p-5 text-white shadow">
          <FiFileText className="text-3xl" aria-hidden="true" />
          <p className="mt-3 text-4xl font-bold">{bnNumber(members.length)}</p>
          <p className="text-sm text-white/90">জন সদস্য PDF-এ থাকবেন</p>
          <p className="mt-4 text-xs text-white/80">A4 পেজ · লোগো, হেডার, ফুটার, পৃষ্ঠা নম্বর ও তৈরির তারিখসহ। মোবাইল নম্বর ও Username কখনো PDF-এ থাকে না।</p>
        </div>
        <button type="button" disabled={Boolean(progress)} onClick={() => run("download")} className={`${primaryButton} w-full py-3`}><FiDownload aria-hidden="true" /> PDF ডাউনলোড</button>
        <button type="button" disabled={Boolean(progress)} onClick={() => run("print")} className={`${secondaryButton} w-full py-3`}><FiPrinter aria-hidden="true" /> প্রিন্ট</button>
        {progress ? <p role="status" className="text-center text-sm text-gray-600">{progress}</p> : null}
      </aside>
    </div>
  );
}
