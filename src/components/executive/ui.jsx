/* eslint-disable react/prop-types */
/* eslint-disable react-refresh/only-export-components */
import { FiFileText, FiImage, FiX } from "react-icons/fi";

export const MEMBER_STATUS = {
  active: { label: "সক্রিয়", tone: "bg-emerald-50 text-emerald-800 ring-emerald-200" },
  inactive: { label: "নিষ্ক্রিয়", tone: "bg-gray-100 text-gray-700 ring-gray-300" },
  suspended: { label: "স্থগিত", tone: "bg-rose-50 text-rose-800 ring-rose-200" },
};

export const NEW_MEMBER_DAYS = 30;
export const isNewMember = (m) => Date.now() - Date.parse(m.created_at) < NEW_MEMBER_DAYS * 86400000;

export const MESSAGE_KIND = {
  personal: "ব্যক্তিগত বার্তা",
  announcement: "ঘোষণা",
  notice: "গুরুত্বপূর্ণ নোটিশ",
  task: "কাজের নোটিফিকেশন",
  reminder: "রিমাইন্ডার",
  general: "সাধারণ বার্তা",
  suggestion: "পরামর্শ",
  complaint: "অভিযোগ",
};

export const TASK_STATUS = {
  assigned: { label: "নতুন কাজ", tone: "bg-amber-50 text-amber-800 ring-amber-200" },
  accepted: { label: "গৃহীত", tone: "bg-sky-50 text-sky-800 ring-sky-200" },
  declined: { label: "প্রত্যাখ্যাত", tone: "bg-gray-100 text-gray-700 ring-gray-300" },
  in_progress: { label: "চলমান", tone: "bg-indigo-50 text-indigo-800 ring-indigo-200" },
  submitted: { label: "রিপোর্ট জমা", tone: "bg-violet-50 text-violet-800 ring-violet-200" },
  completed: { label: "সম্পন্ন", tone: "bg-emerald-50 text-emerald-800 ring-emerald-200" },
  returned: { label: "সংশোধনের জন্য ফেরত", tone: "bg-rose-50 text-rose-800 ring-rose-200" },
};

export const REVIEW_STATUS = {
  submitted: { label: "জমা হয়েছে", tone: "bg-amber-50 text-amber-800 ring-amber-200" },
  under_review: { label: "পর্যালোচনায়", tone: "bg-sky-50 text-sky-800 ring-sky-200" },
  accepted: { label: "গৃহীত", tone: "bg-emerald-50 text-emerald-800 ring-emerald-200" },
  declined: { label: "গৃহীত হয়নি", tone: "bg-rose-50 text-rose-800 ring-rose-200" },
  implemented: { label: "বাস্তবায়িত", tone: "bg-emerald-50 text-emerald-800 ring-emerald-200" },
  reviewed: { label: "দেখা হয়েছে", tone: "bg-sky-50 text-sky-800 ring-sky-200" },
  needs_changes: { label: "সংশোধন প্রয়োজন", tone: "bg-rose-50 text-rose-800 ring-rose-200" },
  pending: { label: "অনুমোদনের অপেক্ষায়", tone: "bg-amber-50 text-amber-800 ring-amber-200" },
  approved: { label: "অনুমোদিত", tone: "bg-emerald-50 text-emerald-800 ring-emerald-200" },
  rejected: { label: "বাতিল", tone: "bg-rose-50 text-rose-800 ring-rose-200" },
  open: { label: "মতামত গ্রহণ চলছে", tone: "bg-emerald-50 text-emerald-800 ring-emerald-200" },
  closed: { label: "বন্ধ", tone: "bg-gray-100 text-gray-700 ring-gray-300" },
};

export const NOTICE_CATEGORY = {
  notice: "নোটিশ",
  announcement: "ঘোষণা",
  instruction: "গুরুত্বপূর্ণ নির্দেশনা",
  meeting: "সভা ও মিটিং",
  internal: "অভ্যন্তরীণ নোটিশ",
};

export const ADVICE_KIND = { advice: "পরামর্শ", opinion: "মতামত", proposal: "প্রস্তাব" };
export const PRIORITY = { low: "কম", normal: "সাধারণ", high: "জরুরি", urgent: "অতি জরুরি" };

export function Badge({ map, value, className = "" }) {
  const item = map[value] || { label: value, tone: "bg-gray-100 text-gray-700 ring-gray-200" };
  return <span className={`inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset ${item.tone} ${className}`}>{item.label}</span>;
}

export const bnNumber = (value) => Number(value || 0).toLocaleString("bn-BD");

export function formatDate(value, withTime = false) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString("bn-BD", {
    timeZone: "Asia/Dhaka",
    day: "numeric",
    month: "long",
    year: "numeric",
    ...(withTime ? { hour: "numeric", minute: "2-digit" } : {}),
  });
}

export function MemberAvatar({ member, size = "h-14 w-14", text = "text-lg" }) {
  const name = member?.fullName || member?.full_name || "";
  const photo = member?.photoUrl || member?.photo_url;
  const initials = name.trim().split(/\s+/).slice(-2).map((part) => part[0]).join("");
  if (photo) return <img src={photo} alt={name} loading="lazy" className={`${size} shrink-0 rounded-2xl object-cover ring-2 ring-white shadow`} />;
  return (
    <div aria-hidden="true" className={`${size} ${text} flex shrink-0 items-center justify-center rounded-2xl bg-primary font-bold text-white shadow ring-2 ring-white`}>
      {initials || "?"}
    </div>
  );
}

export function Attachments({ files }) {
  if (!files?.length) return null;
  return (
    <ul className="mt-2 flex flex-wrap gap-2">
      {files.map((file) => (
        <li key={file.path}>
          {file.url ? (
            <a href={file.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-2.5 py-1.5 text-xs font-medium text-gray-700 hover:border-primary hover:text-primary">
              {file.type === "application/pdf" ? <FiFileText aria-hidden="true" /> : <FiImage aria-hidden="true" />}
              {file.name}
            </a>
          ) : (
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-gray-200 px-2.5 py-1.5 text-xs text-gray-500">{file.name}</span>
          )}
        </li>
      ))}
    </ul>
  );
}

export function EmptyState({ icon: Icon, title, text }) {
  return (
    <div className="rounded-2xl border border-dashed border-gray-300 bg-white px-6 py-10 text-center">
      {Icon ? <Icon className="mx-auto h-8 w-8 text-gray-400" aria-hidden="true" /> : null}
      <p className="mt-3 font-semibold text-gray-700">{title}</p>
      {text ? <p className="mt-1 text-sm text-gray-500">{text}</p> : null}
    </div>
  );
}

export function Modal({ title, onClose, children, wide = false }) {
  return (
    <div className="fixed inset-0 z-[10000] flex items-end justify-center bg-gray-900/50 p-0 sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label={title} onClick={onClose}>
      <div className={`max-h-[92vh] w-full overflow-y-auto rounded-t-3xl bg-white shadow-2xl sm:rounded-3xl ${wide ? "sm:max-w-3xl" : "sm:max-w-lg"}`} onClick={(event) => event.stopPropagation()}>
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-gray-100 bg-white px-5 py-4">
          <h3 className="text-lg font-bold text-gray-800">{title}</h3>
          <button type="button" onClick={onClose} className="rounded-full p-2 text-gray-500 hover:bg-gray-100" aria-label="বন্ধ করুন"><FiX /></button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  );
}

export const inputClass = "mt-1.5 w-full rounded-xl border border-gray-300 bg-white px-4 py-2.5 text-gray-800 outline-primary focus:border-primary";
export const labelClass = "block text-sm font-semibold text-gray-700";
export const primaryButton = "inline-flex items-center justify-center gap-2 rounded-xl bg-primary px-5 py-2.5 font-semibold text-white shadow-sm transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60";
export const secondaryButton = "inline-flex items-center justify-center gap-2 rounded-xl border border-gray-300 bg-white px-4 py-2.5 font-semibold text-gray-700 transition hover:bg-gray-50 disabled:opacity-60";
