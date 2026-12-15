// Builds PDF document definitions for executive member lists (Bangla or English).
const DATE_LOCALE = { bn: "bn-BD", en: "en-GB" };

const TEXT = {
  bn: {
    title: "নির্বাহী সদস্য তালিকা", serial: "ক্রমিক", photo: "ছবি", name: "নাম", father: "পিতার নাম", designation: "পদবি", address: "ঠিকানা",
    page: "পৃষ্ঠা", generated: "তৈরির তারিখ", empty: "কোনো সদস্য নেই।", total: "মোট সদস্য", committee: "কমিটি", term: "মেয়াদ",
    intro: (name) => `${name} একটি অলাভজনক ও জনকল্যাণমূলক সংস্থা। এই তালিকায় সংস্থার নির্বাহী সদস্যদের তথ্য দেওয়া হলো।`,
  },
  en: {
    title: "Executive Members", serial: "SL", photo: "Photo", name: "Name", father: "Father's name", designation: "Designation", address: "Address",
    page: "Page", generated: "Generated", empty: "No members.", total: "Total members", committee: "Committee", term: "Term",
    intro: (name) => `${name} is a non-profit social welfare organisation. This document lists its executive members.`,
  },
};

export const ORG_NAME_EN = "Al-Ahsan Foundation Bangladesh";

export function buildMemberDoc({ members, lang = "bn", includePhotos = true, includeAddress = true, siteName, logo, title, subtitle, intro, committee, term }) {
  const t = TEXT[lang];
  const num = (n) => Number(n).toLocaleString(DATE_LOCALE[lang]);
  const pick = (m, bn, en) => (lang === "en" ? m[en] || m[bn] : m[bn]) || "";
  const columns = [
    { key: "serial", label: t.serial, width: "48px", align: "center", bold: true },
    ...(includePhotos ? [{ key: "photo", label: t.photo, width: "62px", type: "photo", initialsFrom: "name" }] : []),
    { key: "name", label: t.name, width: includeAddress ? "24%" : "30%", bold: true },
    { key: "father", label: t.father, width: includeAddress ? "20%" : "27%" },
    { key: "designation", label: t.designation, width: includeAddress ? "17%" : "auto" },
    ...(includeAddress ? [{ key: "address", label: t.address }] : []),
  ];
  const rows = members.map((m) => ({
    serial: num(m.serial_no),
    photo: m.photo_url || "",
    name: pick(m, "full_name", "full_name_en"),
    father: pick(m, "father_name", "father_name_en"),
    designation: pick(m, "designation", "designation_en"),
    address: lang === "en" ? m.area_en || m.address || m.area : m.address || m.area,
  }));
  const meta = [committee ? `${t.committee}: ${committee}` : "", term ? `${t.term}: ${term}` : ""].filter(Boolean).join(" · ");
  const org = lang === "en" ? ORG_NAME_EN : siteName;
  return {
    siteName: org,
    logo,
    title: title || t.title,
    subtitle: subtitle || meta,
    intro: intro ?? t.intro(org),
    summary: [[t.total, num(members.length)]],
    columns,
    rows,
    labels: { page: t.page, generated: t.generated, empty: t.empty },
    generatedAt: new Date().toLocaleDateString(DATE_LOCALE[lang], { day: "numeric", month: "long", year: "numeric" }),
    formatNumber: num,
  };
}

export function pdfFileName(title) {
  const date = new Date().toISOString().slice(0, 10);
  const slug = String(title || "executive-members").normalize("NFKD").replace(/[^\w\u0980-\u09FF]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "executive-members";
  return `${slug}-${date}.pdf`;
}
