/* eslint-disable react/prop-types */
import { useEffect, useState } from "react";
import { Helmet } from "react-helmet";
import { Link, useNavigate } from "react-router-dom";
import { FiArrowLeft, FiEye, FiEyeOff, FiKey, FiLock, FiLogIn, FiShield, FiUser } from "react-icons/fi";
import { useBranding } from "../context/BrandingContext";
import { executiveApi, getExecutiveSession, saveExecutiveSession } from "../utils/executiveApi";
import { inputClass, labelClass, primaryButton } from "../components/executive/ui";

function PasswordInput({ id, value, onChange, autoComplete, label, hint }) {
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
      {hint ? <span className="mt-1 block text-xs font-normal text-gray-500">{hint}</span> : null}
    </label>
  );
}

const ExecutiveLogin = () => {
  const { settings } = useBranding();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [login, setLogin] = useState({ username: "", password: "" });
  const [change, setChange] = useState(null); // { token, name }
  const [passwords, setPasswords] = useState({ newPassword: "", confirmPassword: "" });

  useEffect(() => {
    if (getExecutiveSession()) navigate("/executive-members/dashboard", { replace: true });
  }, [navigate]);

  const finish = (result) => {
    saveExecutiveSession({ token: result.token, member: result.member });
    navigate("/executive-members/dashboard", { replace: true });
  };

  const submitLogin = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const result = await executiveApi.login(login.username, login.password);
      if (result.mustChangePassword) {
        setChange({ token: result.changeToken, name: result.member?.fullName || "" });
        setLogin((l) => ({ ...l, password: "" }));
      } else finish(result);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const submitPassword = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      finish(await executiveApi.firstPassword({ changeToken: change.token, ...passwords }));
    } catch (err) {
      if (err.code === "step_expired") { setChange(null); setPasswords({ newPassword: "", confirmPassword: "" }); }
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="mx-auto max-w-5xl pb-12">
      <Helmet><title>নির্বাহী সদস্য লগইন - {settings.siteName}</title></Helmet>
      <Link to="/executive-members" className="inline-flex items-center gap-2 text-sm font-semibold text-primary hover:underline"><FiArrowLeft aria-hidden="true" /> নির্বাহী সদস্য তালিকা</Link>

      <div className="mt-4 grid overflow-hidden rounded-3xl border border-gray-100 bg-white shadow-lg md:grid-cols-[1fr_1.1fr]">
        <aside className="relative overflow-hidden bg-primary p-8 text-white">
          <div aria-hidden="true" className="absolute -right-16 -top-16 h-56 w-56 rounded-full bg-white/10" />
          <div aria-hidden="true" className="absolute -bottom-20 left-10 h-44 w-44 rounded-full bg-white/10" />
          <div className="relative">
            <img src={settings.logo} alt="" className="h-14 w-14 rounded-2xl bg-white object-contain p-1.5 shadow" />
            <h1 className="mt-6 text-2xl font-bold leading-snug sm:text-3xl">নির্বাহী সদস্য পোর্টাল</h1>
            <p className="mt-3 text-white/90">{settings.siteName}-এর নির্বাহী সদস্যদের জন্য আলাদা ও নিরাপদ লগইন।</p>
            <ul className="mt-8 space-y-4 text-sm">
              {[
                [FiUser, "অ্যাডমিন আপনাকে একটি Username ও অস্থায়ী পাসওয়ার্ড দেবেন।"],
                [FiKey, "প্রথমবার লগইনের পর নিজের নতুন পাসওয়ার্ড তৈরি করবেন।"],
                [FiLock, "এরপর Username ও নিজের পাসওয়ার্ড দিয়ে লগইন করবেন।"],
              ].map(([Icon, text], i) => (
                <li key={text} className="flex gap-3">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-white/15 font-bold">{(i + 1).toLocaleString("bn-BD")}</span>
                  <span className="pt-1.5"><Icon className="mr-1.5 inline" aria-hidden="true" />{text}</span>
                </li>
              ))}
            </ul>
            <p className="mt-8 text-xs text-white/75">সাধারণ সদস্যরা আগের মতো Google দিয়ে <Link to="/login" className="font-semibold underline">লগইন</Link> করবেন।</p>
          </div>
        </aside>

        <section className="p-6 sm:p-10">
          {!change ? (
            <form onSubmit={submitLogin} className="space-y-5" noValidate>
              <div>
                <h2 className="text-2xl font-bold text-gray-800">লগইন করুন</h2>
                <p className="mt-1 text-sm text-gray-500">অ্যাডমিনের দেওয়া Username ও পাসওয়ার্ড দিন।</p>
              </div>
              <label className={labelClass} htmlFor="exec-username">Username
                <input id="exec-username" value={login.username} onChange={(e) => setLogin({ ...login, username: e.target.value })} autoComplete="username" autoCapitalize="none" spellCheck="false" required placeholder="যেমন rahim.01" className={inputClass} />
              </label>
              <PasswordInput id="exec-password" label="পাসওয়ার্ড" value={login.password} onChange={(e) => setLogin({ ...login, password: e.target.value })} autoComplete="current-password" />
              {error ? <p role="alert" className="rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-800">{error}</p> : null}
              <button type="submit" disabled={busy || !login.username.trim() || !login.password} className={`${primaryButton} w-full py-3`}>
                <FiLogIn aria-hidden="true" /> {busy ? "যাচাই হচ্ছে…" : "লগইন"}
              </button>
              <p className="text-center text-xs text-gray-500">পাসওয়ার্ড ভুলে গেলে অ্যাডমিনকে জানান; তিনি নতুন অস্থায়ী পাসওয়ার্ড দেবেন।</p>
            </form>
          ) : (
            <form onSubmit={submitPassword} className="space-y-5">
              <div>
                <p className="inline-flex items-center gap-2 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800"><FiShield aria-hidden="true" /> প্রথমবার লগইন</p>
                <h2 className="mt-3 text-2xl font-bold text-gray-800">{change.name ? `স্বাগতম, ${change.name}` : "স্বাগতম"}</h2>
                <p className="mt-1 text-sm text-gray-500">নিরাপত্তার জন্য এখনই নিজের নতুন পাসওয়ার্ড তৈরি করুন। অস্থায়ী পাসওয়ার্ড আর কাজ করবে না।</p>
              </div>
              <PasswordInput id="new-password" label="নতুন পাসওয়ার্ড" value={passwords.newPassword} onChange={(e) => setPasswords({ ...passwords, newPassword: e.target.value })} autoComplete="new-password" hint="কমপক্ষে ৮ অক্ষর, অন্তত একটি অক্ষর ও একটি সংখ্যা।" />
              <PasswordInput id="confirm-password" label="নতুন পাসওয়ার্ড আবার লিখুন" value={passwords.confirmPassword} onChange={(e) => setPasswords({ ...passwords, confirmPassword: e.target.value })} autoComplete="new-password" />
              {error ? <p role="alert" className="rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-800">{error}</p> : null}
              <button type="submit" disabled={busy} className={`${primaryButton} w-full py-3`}><FiKey aria-hidden="true" /> {busy ? "সংরক্ষণ হচ্ছে…" : "পাসওয়ার্ড সংরক্ষণ করে প্রবেশ করুন"}</button>
            </form>
          )}
        </section>
      </div>
    </main>
  );
};

export default ExecutiveLogin;
