import { useEffect, useMemo, useState } from "react";
import { Helmet } from "react-helmet";
import { Link } from "react-router-dom";
import toast from "react-hot-toast";
import { FiArrowRight, FiDownload, FiLock, FiMapPin, FiPrinter, FiSearch, FiShield, FiUser, FiUsers, FiX } from "react-icons/fi";
import { useBranding } from "../context/BrandingContext";
import { executiveApi } from "../utils/executiveApi";
import { EmptyState, MemberAvatar, bnNumber } from "../components/executive/ui";
import { buildMemberDoc, pdfFileName } from "../components/executive/memberDocs";

const selectClass = "w-full rounded-xl border border-gray-300 bg-white px-3 py-2.5 text-gray-800 outline-primary";
const toDocMember = (m) => ({
  serial_no: m.serialNo, full_name: m.fullName, father_name: m.fatherName, designation: m.designation, area: m.area, photo_url: m.photoUrl,
  full_name_en: m.fullNameEn, father_name_en: m.fatherNameEn, designation_en: m.designationEn, area_en: m.areaEn,
});

const ExecutiveMembers = () => {
  const { settings } = useBranding();
  const [members, setMembers] = useState([]);
  const [state, setState] = useState("loading");
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [designation, setDesignation] = useState("");
  const [area, setArea] = useState("");
  const [committee, setCommittee] = useState("");
  const [pdfBusy, setPdfBusy] = useState("");

  useEffect(() => {
    let active = true;
    executiveApi.publicMembers()
      .then((data) => { if (active) { setMembers(data.members || []); setState("ready"); } })
      .catch((err) => { if (active) { setError(err.message); setState("error"); } });
    return () => { active = false; };
  }, []);

  const options = useMemo(() => {
    const uniq = (key) => [...new Set(members.map((m) => m[key]).filter(Boolean))].sort((a, b) => a.localeCompare(b, "bn"));
    return { designations: uniq("designation"), areas: uniq("area"), committees: uniq("committee") };
  }, [members]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return members.filter((m) => (!designation || m.designation === designation) && (!area || m.area === area) && (!committee || m.committee === committee)
      && (!q || [m.fullName, m.fatherName, m.area, m.designation, m.fullNameEn, m.designationEn].some((v) => String(v || "").toLowerCase().includes(q))));
  }, [members, query, designation, area, committee]);

  const filtersOn = Boolean(query || designation || area || committee);
  const clearFilters = () => { setQuery(""); setDesignation(""); setArea(""); setCommittee(""); };

  const makePdf = async (kind) => {
    if (!filtered.length) return;
    setPdfBusy(kind);
    try {
      const { downloadPdf, printPdf } = await import("../components/executive/pdfEngine");
      const subtitle = [designation, area, committee].filter(Boolean).join(" · ");
      const doc = buildMemberDoc({ members: filtered.map(toDocMember), lang: "bn", includePhotos: true, includeAddress: true, siteName: settings.siteName, logo: settings.logo, subtitle });
      doc.columns = doc.columns.map((c) => (c.key === "address" ? { ...c, label: "এলাকা" } : c));
      if (kind === "print") await printPdf(doc); else await downloadPdf(doc, pdfFileName("executive-members"));
    } catch (err) {
      console.error(err);
      toast.error("PDF তৈরি করা যায়নি। আবার চেষ্টা করুন।");
    } finally {
      setPdfBusy("");
    }
  };

  const areaCount = useMemo(() => new Set(members.map((m) => m.area)).size, [members]);

  return (
    <main className="pb-10">
      <Helmet><title>নির্বাহী সদস্য - {settings.siteName}</title></Helmet>

      <section className="relative overflow-hidden rounded-3xl bg-primary px-6 py-10 text-white shadow-lg sm:px-10 sm:py-14">
        <div aria-hidden="true" className="absolute -right-16 -top-16 h-56 w-56 rounded-full bg-white/10" />
        <div aria-hidden="true" className="absolute -bottom-20 right-24 h-40 w-40 rounded-full bg-white/10" />
        <div className="relative max-w-3xl">
          <p className="inline-flex items-center gap-2 rounded-full bg-white/15 px-3 py-1 text-sm font-semibold">
            <FiUsers aria-hidden="true" /> {settings.siteName}
          </p>
          <h1 className="mt-4 text-3xl font-bold leading-tight sm:text-4xl">নির্বাহী সদস্যবৃন্দ</h1>
          <p className="mt-3 text-white/90 sm:text-lg">
            ফাউন্ডেশনের সাংগঠনিক ও মানবিক কার্যক্রম পরিচালনায় যাঁরা দায়িত্ব পালন করছেন, তাঁদের পরিচিতি।
          </p>
          {state === "ready" && members.length > 0 ? (
            <dl className="mt-6 flex flex-wrap gap-3">
              <div className="rounded-2xl bg-white/15 px-4 py-2.5">
                <dt className="text-xs text-white/80">মোট সদস্য</dt>
                <dd className="text-xl font-bold">{bnNumber(members.length)} জন</dd>
              </div>
              <div className="rounded-2xl bg-white/15 px-4 py-2.5">
                <dt className="text-xs text-white/80">এলাকা</dt>
                <dd className="text-xl font-bold">{bnNumber(areaCount)}টি</dd>
              </div>
            </dl>
          ) : null}
        </div>
      </section>

      <section className="mt-8" aria-labelledby="member-list-title">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 id="member-list-title" className="text-2xl font-bold text-gray-800">সদস্য তালিকা</h2>
            <p className="mt-1 text-sm text-gray-500">ক্রমিক নম্বর অনুযায়ী সাজানো{filtersOn && members.length ? ` · ${bnNumber(filtered.length)} জন দেখানো হচ্ছে` : ""}</p>
          </div>
          {members.length > 0 ? (
            <div className="flex gap-2">
              <button type="button" disabled={Boolean(pdfBusy) || !filtered.length} onClick={() => makePdf("pdf")} className="inline-flex items-center gap-2 rounded-xl border border-gray-300 bg-white px-4 py-2.5 text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-60"><FiDownload aria-hidden="true" /> {pdfBusy === "pdf" ? "তৈরি হচ্ছে…" : "PDF"}</button>
              <button type="button" disabled={Boolean(pdfBusy) || !filtered.length} onClick={() => makePdf("print")} className="inline-flex items-center gap-2 rounded-xl border border-gray-300 bg-white px-4 py-2.5 text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-60"><FiPrinter aria-hidden="true" /> {pdfBusy === "print" ? "তৈরি হচ্ছে…" : "প্রিন্ট"}</button>
            </div>
          ) : null}
        </div>

        {members.length > 0 ? (
          <div className="mt-4 grid gap-3 rounded-2xl border border-gray-100 bg-white p-3 shadow-sm sm:grid-cols-2 lg:grid-cols-[1.5fr_1fr_1fr_auto]">
            <label className="relative block">
              <span className="sr-only">সদস্য খুঁজুন</span>
              <FiSearch aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
              <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="নাম, পদবি বা এলাকা লিখে খুঁজুন" className="w-full rounded-xl border border-gray-300 bg-white py-2.5 pl-10 pr-4 outline-primary" />
            </label>
            <select value={designation} onChange={(e) => setDesignation(e.target.value)} className={selectClass} aria-label="পদবি অনুযায়ী">
              <option value="">সব পদবি</option>
              {options.designations.map((d) => <option key={d} value={d}>{d}</option>)}
            </select>
            <select value={area} onChange={(e) => setArea(e.target.value)} className={selectClass} aria-label="এলাকা অনুযায়ী">
              <option value="">সব এলাকা</option>
              {options.areas.map((d) => <option key={d} value={d}>{d}</option>)}
            </select>
            {options.committees.length ? (
              <select value={committee} onChange={(e) => setCommittee(e.target.value)} className={`${selectClass} sm:col-span-2 lg:col-span-1`} aria-label="কমিটি অনুযায়ী">
                <option value="">সব কমিটি</option>
                {options.committees.map((d) => <option key={d} value={d}>{d}</option>)}
              </select>
            ) : filtersOn ? (
              <button type="button" onClick={clearFilters} className="inline-flex items-center justify-center gap-1.5 rounded-xl px-3 py-2.5 text-sm font-semibold text-gray-600 hover:bg-gray-100"><FiX aria-hidden="true" /> মুছুন</button>
            ) : <span className="hidden lg:block" />}
          </div>
        ) : null}

        <div className="mt-5">
          {state === "loading" ? (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" aria-busy="true">
              {[0, 1, 2].map((i) => <div key={i} className="h-36 animate-pulse rounded-2xl bg-white shadow-sm" />)}
            </div>
          ) : null}
          {state === "error" ? (
            <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 p-5 text-rose-800">{error}</div>
          ) : null}
          {state === "ready" && members.length === 0 ? (
            <EmptyState icon={FiUsers} title="এখনও কোনো নির্বাহী সদস্যের তথ্য প্রকাশ করা হয়নি" text="অ্যাডমিন প্যানেল থেকে সদস্য যুক্ত করা হলে এখানে দেখা যাবে।" />
          ) : null}
          {state === "ready" && members.length > 0 && filtered.length === 0 ? (
            <div className="text-center"><EmptyState icon={FiSearch} title="এই খোঁজে কোনো সদস্য পাওয়া যায়নি" /><button type="button" onClick={clearFilters} className="mt-2 text-sm font-semibold text-primary hover:underline">সব ফিল্টার মুছুন</button></div>
          ) : null}
          {filtered.length > 0 ? (
            <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {filtered.map((member) => (
                <li key={member.id} className="group relative flex gap-4 rounded-2xl border border-gray-100 bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md">
                  <span className="absolute right-4 top-4 rounded-lg bg-gray-100 px-2 py-0.5 text-xs font-bold text-gray-600" title="ক্রমিক নম্বর">
                    #{bnNumber(member.serialNo)}
                  </span>
                  <MemberAvatar member={member} size="h-16 w-16" text="text-xl" />
                  <div className="min-w-0 flex-1 pr-8">
                    <h3 className="text-lg font-bold leading-snug text-gray-800">{member.fullName}</h3>
                    {member.designation ? <p className="mt-0.5 text-sm font-semibold text-primary">{member.designation}</p> : null}
                    <p className="mt-2 flex items-center gap-1.5 text-sm text-gray-600"><FiUser aria-hidden="true" className="shrink-0 text-gray-400" /> পিতা: {member.fatherName}</p>
                    <p className="mt-1 flex items-center gap-1.5 text-sm text-gray-600"><FiMapPin aria-hidden="true" className="shrink-0 text-gray-400" /> {member.area}</p>
                    {member.committee || member.termLabel ? <p className="mt-2 inline-block rounded-full bg-gray-100 px-2.5 py-0.5 text-xs text-gray-600">{[member.committee, member.termLabel].filter(Boolean).join(" · ")}</p> : null}
                  </div>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      </section>

      <section className="mt-12 overflow-hidden rounded-3xl border border-gray-100 bg-white shadow-sm" aria-labelledby="exec-login-title">
        <div className="grid gap-6 p-6 sm:p-8 md:grid-cols-[1fr_auto] md:items-center">
          <div className="flex gap-4">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-primary text-white"><FiShield className="h-6 w-6" aria-hidden="true" /></div>
            <div>
              <h2 id="exec-login-title" className="text-xl font-bold text-gray-800">নির্বাহী সদস্য লগইন</h2>
              <p className="mt-1 text-gray-600">
                নির্বাহী সদস্যরা অ্যাডমিনের দেওয়া Username ও পাসওয়ার্ড দিয়ে নিজের ড্যাশবোর্ডে প্রবেশ করবেন। প্রথমবার লগইনের পর নিজের নতুন পাসওয়ার্ড তৈরি করতে হবে।
              </p>
              <p className="mt-2 flex items-center gap-1.5 text-xs text-gray-500"><FiLock aria-hidden="true" /> সাধারণ সদস্যদের Google লগইন আগের মতোই থাকবে।</p>
            </div>
          </div>
          <Link to="/executive-members/login" className="inline-flex items-center justify-center gap-2 rounded-xl bg-primary px-6 py-3 font-semibold text-white shadow hover:opacity-90">
            নির্বাহী সদস্য লগইন <FiArrowRight aria-hidden="true" />
          </Link>
        </div>
      </section>
    </main>
  );
};

export default ExecutiveMembers;
