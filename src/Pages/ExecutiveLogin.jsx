/* eslint-disable react/prop-types */
import { useEffect, useState } from "react";
import { Helmet } from "react-helmet";
import { Link, useNavigate } from "react-router-dom";
import { FiArrowLeft, FiCheckCircle, FiClock, FiEye, FiEyeOff, FiKey, FiLogIn, FiPhone, FiShield, FiUserCheck } from "react-icons/fi";
import { useBranding } from "../context/BrandingContext";
import { executiveApi, getExecutiveSession, saveExecutiveSession } from "../utils/executiveApi";
import { inputClass, labelClass, primaryButton, secondaryButton } from "../components/executive/ui";

const STEPS = [
  { id: 1, label: "মোবাইল নম্বর", icon: FiPhone },
  { id: 2, label: "পরিচয় যাচাই", icon: FiUserCheck },
  { id: 3, label: "পাসওয়ার্ড", icon: FiKey },
  { id: 4, label: "অনুমোদন", icon: FiClock },
];

function PasswordInput({ id, value, onChange, autoComplete, label }) {
  const [show, setShow] = useState(false);
  return (
    <label className={labelClass} htmlFor={id}>
      {label}
      <span className="relative block">
        <input id={id} type={show ? "text" : "password"} value={value} onChange={onChange} autoComplete={autoComplete} required className={`${inputClass} pr-12`} />
        <button type="button" onClick={() => setShow((s) => !s)} className="absolute right-2 top-1/2 mt-0.5 -translate-y-1/2 rounded-lg p-2 text-gray-500 hover:bg-gray-100" aria-label={show ? "পাসওয়ার্ড লুকান" : "পাসওয়ার্ড দেখুন"}>
          {show ? <FiEyeOff /> : <FiEye />}
        </button>
      </span>
    </label>
  );
}

const ExecutiveLogin = () => {
  const { settings } = useBranding();
  const navigate = useNavigate();
  const [mode, setMode] = useState("login");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");

  const [login, setLogin] = useState({ mobile: "", password: "" });

  const [step, setStep] = useState(1);
  const [mobile, setMobile] = useState("");
  const [verifyToken, setVerifyToken] = useState("");
  const [codeRequired, setCodeRequired] = useState(false);
  const [identity, setIdentity] = useState({ fullName: "", fatherName: "", area: "", activationCode: "" });
  const [setupToken, setSetupToken] = useState("");
  const [passwords, setPasswords] = useState({ password: "", confirmPassword: "" });
  const [doneMessage, setDoneMessage] = useState("");
  const [doneApproved, setDoneApproved] = useState(false);

  useEffect(() => {
    if (getExecutiveSession()) navigate("/executive-members/dashboard", { replace: true });
  }, [navigate]);

  const switchMode = (next) => {
    setMode(next);
    setError("");
    setInfo("");
  };

  const restartSetup = (message = "") => {
    setStep(1);
    setVerifyToken("");
    setSetupToken("");
    setPasswords({ password: "", confirmPassword: "" });
    setError(message);
  };

  const run = async (fn) => {
    setBusy(true);
    setError("");
    setInfo("");
    try {
      await fn();
    } catch (err) {
      if (err.code === "step_expired") restartSetup(err.message);
      else setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const submitLogin = (event) => {
    event.preventDefault();
    run(async () => {
      try {
        const data = await executiveApi.login(login.mobile, login.password);
        saveExecutiveSession({ token: data.token, member: data.member });
        navigate("/executive-members/dashboard", { replace: true });
      } catch (err) {
        if (err.code === "pending_approval") setInfo(err.message);
        else throw err;
      }
    });
  };

  const submitMobile = (event) => {
    event.preventDefault();
    run(async () => {
      try {
        const data = await executiveApi.verifyMobile(mobile);
        setVerifyToken(data.verifyToken);
        setCodeRequired(Boolean(data.codeRequired));
        setStep(2);
      } catch (err) {
        if (err.code === "status_approved") {
          setLogin((l) => ({ ...l, mobile }));
          switchMode("login");
          setInfo(err.message);
          return;
        }
        if (err.code === "status_pending_approval") { setInfo(err.message); return; }
        throw err;
      }
    });
  };

  const submitIdentity = (event) => {
    event.preventDefault();
    run(async () => {
      const data = await executiveApi.verifyIdentity({ verifyToken, ...identity });
      setSetupToken(data.setupToken);
      setStep(3);
    });
  };

  const submitPassword = (event) => {
    event.preventDefault();
    if (passwords.password !== passwords.confirmPassword) {
      setError("দুটি পাসওয়ার্ড মেলেনি।");
      return;
    }
    run(async () => {
      const data = await executiveApi.completeSetup({ setupToken, ...passwords });
      setDoneMessage(data.message);
      setDoneApproved(data.accountStatus === "approved");
      setStep(4);
    });
  };

  return (
    <main className="mx-auto max-w-5xl pb-10">
      <Helmet><title>নির্বাহী সদস্য লগইন - {settings.siteName}</title></Helmet>
      <Link to="/executive-members" className="inline-flex items-center gap-2 text-sm font-semibold text-gray-600 hover:text-primary">
        <FiArrowLeft aria-hidden="true" /> নির্বাহী সদস্য তালিকা
      </Link>

      <div className="mt-4 grid overflow-hidden rounded-3xl bg-white shadow-lg md:grid-cols-[0.9fr_1.1fr]">
        <aside className="relative overflow-hidden bg-primary p-7 text-white sm:p-9">
          <div aria-hidden="true" className="absolute -bottom-16 -left-16 h-48 w-48 rounded-full bg-white/10" />
          <div className="relative">
            <img src={settings.logo} alt="" className="h-14 w-14 rounded-2xl bg-white object-contain p-1.5" />
            <h1 className="mt-5 text-2xl font-bold sm:text-3xl">নির্বাহী সদস্য পোর্টাল</h1>
            <p className="mt-2 text-white/90">{settings.siteName}</p>
            <ul className="mt-7 space-y-4 text-sm text-white/90">
              <li className="flex gap-3"><FiShield className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" /> শুধু অ্যাডমিন প্যানেলে নিবন্ধিত নির্বাহী সদস্যরা প্রবেশ করতে পারবেন।</li>
              <li className="flex gap-3"><FiUserCheck className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" /> প্রথমবার মোবাইল নম্বর, নাম, পিতার নাম ও এলাকা মিলিয়ে পরিচয় যাচাই হবে।</li>
              <li className="flex gap-3"><FiClock className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" /> পাসওয়ার্ড তৈরির পর অ্যাডমিনের অনুমোদন লাগবে; পরে আর লাগবে না।</li>
            </ul>
          </div>
        </aside>

        <section className="p-6 sm:p-9">
          <div className="grid grid-cols-2 rounded-2xl bg-gray-100 p-1" role="tablist" aria-label="লগইন অপশন">
            <button type="button" role="tab" aria-selected={mode === "login"} onClick={() => switchMode("login")} className={`rounded-xl px-3 py-2.5 text-sm font-semibold transition ${mode === "login" ? "bg-white text-primary shadow" : "text-gray-600"}`}>লগইন</button>
            <button type="button" role="tab" aria-selected={mode === "setup"} onClick={() => switchMode("setup")} className={`rounded-xl px-3 py-2.5 text-sm font-semibold transition ${mode === "setup" ? "bg-white text-primary shadow" : "text-gray-600"}`}>প্রথমবার যাচাই</button>
          </div>

          {error ? <p role="alert" className="mt-5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{error}</p> : null}
          {info ? <p role="status" className="mt-5 rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-800">{info}</p> : null}

          {mode === "login" ? (
            <form onSubmit={submitLogin} className="mt-6 space-y-4">
              <div>
                <h2 className="text-xl font-bold text-gray-800">নির্বাহী সদস্য লগইন</h2>
                <p className="mt-1 text-sm text-gray-500">নিবন্ধিত মোবাইল নম্বর ও আপনার পাসওয়ার্ড দিন।</p>
              </div>
              <label className={labelClass} htmlFor="exec-login-mobile">মোবাইল নম্বর
                <input id="exec-login-mobile" inputMode="tel" autoComplete="username" placeholder="০১XXXXXXXXX" value={login.mobile} onChange={(e) => setLogin({ ...login, mobile: e.target.value })} required className={inputClass} />
              </label>
              <PasswordInput id="exec-login-password" label="পাসওয়ার্ড" autoComplete="current-password" value={login.password} onChange={(e) => setLogin({ ...login, password: e.target.value })} />
              <button type="submit" disabled={busy} className={`${primaryButton} w-full py-3`}><FiLogIn aria-hidden="true" /> {busy ? "যাচাই হচ্ছে…" : "লগইন করুন"}</button>
              <p className="text-center text-sm text-gray-500">
                প্রথমবার? <button type="button" onClick={() => switchMode("setup")} className="font-semibold text-primary hover:underline">পরিচয় যাচাই করে পাসওয়ার্ড তৈরি করুন</button>
              </p>
              <p className="text-center text-xs text-gray-400">পাসওয়ার্ড ভুলে গেলে অ্যাডমিনের সঙ্গে যোগাযোগ করুন। অ্যাডমিন রিসেট কোড দেবেন।</p>
            </form>
          ) : (
            <div className="mt-6">
              <ol className="mb-6 grid grid-cols-4 gap-2" aria-label="যাচাইয়ের ধাপ">
                {STEPS.map(({ id, label, icon: Icon }) => (
                  <li key={id} className="flex flex-col items-center text-center" aria-current={step === id ? "step" : undefined}>
                    <span className={`flex h-10 w-10 items-center justify-center rounded-full border-2 ${step > id ? "border-emerald-500 bg-emerald-500 text-white" : step === id ? "border-primary bg-primary text-white" : "border-gray-200 text-gray-400"}`}>
                      {step > id ? <FiCheckCircle aria-hidden="true" /> : <Icon aria-hidden="true" />}
                    </span>
                    <span className={`mt-1.5 text-[11px] font-semibold sm:text-xs ${step >= id ? "text-gray-800" : "text-gray-400"}`}>{label}</span>
                  </li>
                ))}
              </ol>

              {step === 1 ? (
                <form onSubmit={submitMobile} className="space-y-4">
                  <div>
                    <h2 className="text-xl font-bold text-gray-800">ধাপ ১: মোবাইল নম্বর</h2>
                    <p className="mt-1 text-sm text-gray-500">অ্যাডমিন প্যানেলে যে নম্বর দিয়ে আপনাকে নিবন্ধন করা হয়েছে, সেটি লিখুন।</p>
                  </div>
                  <label className={labelClass} htmlFor="exec-setup-mobile">মোবাইল নম্বর
                    <input id="exec-setup-mobile" inputMode="tel" autoComplete="tel" placeholder="০১XXXXXXXXX" value={mobile} onChange={(e) => setMobile(e.target.value)} required className={inputClass} />
                  </label>
                  <button type="submit" disabled={busy} className={`${primaryButton} w-full py-3`}>{busy ? "মিলিয়ে দেখা হচ্ছে…" : "পরবর্তী ধাপ"}</button>
                </form>
              ) : null}

              {step === 2 ? (
                <form onSubmit={submitIdentity} className="space-y-4">
                  <div>
                    <h2 className="text-xl font-bold text-gray-800">ধাপ ২: ব্যক্তিগত তথ্য যাচাই</h2>
                    <p className="mt-1 text-sm text-gray-500">নিবন্ধনের সময় দেওয়া তথ্য হুবহু লিখুন। ৫ বার ভুল হলে যাচাই ৩০ মিনিট বন্ধ থাকবে।</p>
                  </div>
                  <label className={labelClass}>নিজের পূর্ণ নাম
                    <input value={identity.fullName} onChange={(e) => setIdentity({ ...identity, fullName: e.target.value })} required autoComplete="name" className={inputClass} />
                  </label>
                  <label className={labelClass}>পিতার নাম
                    <input value={identity.fatherName} onChange={(e) => setIdentity({ ...identity, fatherName: e.target.value })} required className={inputClass} />
                  </label>
                  <label className={labelClass}>এলাকার নাম
                    <input value={identity.area} onChange={(e) => setIdentity({ ...identity, area: e.target.value })} required className={inputClass} />
                  </label>
                  <label className={labelClass}>অ্যাক্টিভেশন কোড {codeRequired ? <span className="text-rose-600">(আবশ্যক)</span> : <span className="font-normal text-gray-500">(অ্যাডমিন দিয়ে থাকলে)</span>}
                    <input value={identity.activationCode} onChange={(e) => setIdentity({ ...identity, activationCode: e.target.value })} required={codeRequired} placeholder="XXXX-XXXX" autoComplete="one-time-code" className={`${inputClass} font-mono uppercase tracking-widest`} />
                  </label>
                  {!codeRequired ? <p className="rounded-xl bg-gray-50 px-4 py-3 text-xs text-gray-600">কোড না থাকলেও আবেদন করা যাবে; সেক্ষেত্রে অ্যাডমিন সরাসরি আপনার পরিচয় যাচাই করে অনুমোদন দেবেন।</p> : null}
                  <div className="flex gap-3">
                    <button type="button" onClick={() => restartSetup()} className={secondaryButton}>পেছনে</button>
                    <button type="submit" disabled={busy} className={`${primaryButton} flex-1`}>{busy ? "যাচাই হচ্ছে…" : "তথ্য যাচাই করুন"}</button>
                  </div>
                </form>
              ) : null}

              {step === 3 ? (
                <form onSubmit={submitPassword} className="space-y-4">
                  <div>
                    <h2 className="text-xl font-bold text-gray-800">ধাপ ৩: পাসওয়ার্ড তৈরি</h2>
                    <p className="mt-1 text-sm text-gray-500">কমপক্ষে ৮ অক্ষর, অন্তত একটি অক্ষর ও একটি সংখ্যা রাখুন। পাসওয়ার্ড কাউকে জানাবেন না।</p>
                  </div>
                  <PasswordInput id="exec-new-password" label="নতুন পাসওয়ার্ড" autoComplete="new-password" value={passwords.password} onChange={(e) => setPasswords({ ...passwords, password: e.target.value })} />
                  <PasswordInput id="exec-confirm-password" label="পাসওয়ার্ড আবার লিখুন" autoComplete="new-password" value={passwords.confirmPassword} onChange={(e) => setPasswords({ ...passwords, confirmPassword: e.target.value })} />
                  <button type="submit" disabled={busy} className={`${primaryButton} w-full py-3`}>{busy ? "সংরক্ষণ হচ্ছে…" : "পাসওয়ার্ড সংরক্ষণ ও আবেদন জমা"}</button>
                </form>
              ) : null}

              {step === 4 ? (
                <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-6 text-center">
                  {doneApproved ? <FiCheckCircle className="mx-auto h-10 w-10 text-emerald-600" aria-hidden="true" /> : <FiClock className="mx-auto h-10 w-10 text-emerald-600" aria-hidden="true" />}
                  <h2 className="mt-3 text-xl font-bold text-gray-800">{doneApproved ? "পাসওয়ার্ড সংরক্ষিত হয়েছে" : "আবেদন জমা হয়েছে — Pending Approval"}</h2>
                  <p className="mt-2 text-sm text-gray-700">{doneMessage}</p>
                  <button type="button" onClick={() => { setLogin({ mobile, password: "" }); switchMode("login"); }} className={`${primaryButton} mt-5`}>লগইন পাতায় যান</button>
                </div>
              ) : null}
            </div>
          )}
        </section>
      </div>
    </main>
  );
};

export default ExecutiveLogin;
