import { useState, type FormEvent } from "react";
import {
  Mail,
  Lock,
  Eye,
  EyeOff,
  Loader2,
  AlertCircle,
  GraduationCap,
} from "lucide-react";
import { supabase } from "../lib/supabase";

const inputCls =
  "w-full rounded-xl border border-white/20 bg-white/10 py-3 pl-11 pr-4 text-white placeholder:text-indigo-200/60 outline-none transition duration-200 focus:border-white/60 focus:bg-white/15 focus:ring-4 focus:ring-white/10";

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [shakeKey, setShakeKey] = useState(0);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr("");
    const { error } = await supabase.auth.signInWithPassword({
      email: email.includes("@")
        ? email.trim()
        : `${email.trim()}@guru.cbt.local`,
      password,
    });
    setBusy(false);
    if (error) {
      setErr("Email atau password tidak sesuai.");
      setShakeKey((k) => k + 1); // memicu ulang animasi goyang
    }
  };

  return (
    <div className="anim-gradient relative grid min-h-screen place-items-center overflow-hidden bg-gradient-to-br from-[#0F1A6B] via-brand-dark to-brand p-4">
      {/* Latar: blob bergerak dan pola titik */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="anim-blob absolute -left-24 -top-24 h-96 w-96 rounded-full bg-sky-400/30 blur-3xl" />
        <div className="anim-blob anim-delay-300 absolute -bottom-32 -right-24 h-[28rem] w-[28rem] rounded-full bg-indigo-400/30 blur-3xl" />
        <div className="anim-blob anim-delay-200 absolute left-1/2 top-1/3 h-72 w-72 -translate-x-1/2 rounded-full bg-violet-400/20 blur-3xl" />
        <div className="absolute inset-0 bg-[radial-gradient(rgba(255,255,255,0.07)_1px,transparent_1px)] [background-size:22px_22px]" />
        <div className="anim-spin-slow absolute left-1/2 top-1/2 h-[46rem] w-[46rem] -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/5" />
      </div>

      <div className="anim-fade-up relative w-full max-w-md">
        <div className="rounded-3xl border border-white/20 bg-white/10 p-8 shadow-2xl backdrop-blur-xl sm:p-10">
          {/* Logo & judul */}
          <div className="anim-fade-up anim-delay-100 mb-8 text-center">
            <div className="anim-float mx-auto grid h-16 w-16 place-items-center rounded-2xl bg-white text-brand shadow-lg">
              <GraduationCap size={30} strokeWidth={2.2} />
            </div>
            <h1 className="mt-5 text-2xl font-bold tracking-tight text-white">
              CBT Web
            </h1>
            <p className="mt-1 text-sm text-indigo-200">
              Masuk ke panel admin & guru
            </p>
          </div>

          <form onSubmit={submit} className="space-y-5">
            <div className="anim-fade-up anim-delay-200">
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-indigo-200">
                Email
              </label>
              <div className="relative">
                <Mail
                  size={18}
                  className="absolute left-4 top-1/2 -translate-y-1/2 text-indigo-200"
                />
                <input
                  type="email"
                  required
                  autoComplete="username"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="nama@sekolah.sch.id"
                  className={inputCls}
                />
              </div>
            </div>

            <div className="anim-fade-up anim-delay-200">
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-indigo-200">
                Password
              </label>
              <div className="relative">
                <Lock
                  size={18}
                  className="absolute left-4 top-1/2 -translate-y-1/2 text-indigo-200"
                />
                <input
                  type={showPw ? "text" : "password"}
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className={inputCls + " pr-12"}
                />
                <button
                  type="button"
                  onClick={() => setShowPw((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-indigo-200 transition hover:bg-white/10 hover:text-white"
                  aria-label={
                    showPw ? "Sembunyikan password" : "Tampilkan password"
                  }
                >
                  {showPw ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
            </div>

            {err && (
              <div
                key={shakeKey}
                className="anim-shake flex items-center gap-2 rounded-xl border border-red-300/40 bg-red-500/20 px-4 py-3 text-sm text-red-100"
              >
                <AlertCircle size={16} className="shrink-0" />
                {err}
              </div>
            )}

            <div className="anim-fade-up anim-delay-300 pt-1">
              <button
                type="submit"
                disabled={busy}
                className="group relative w-full overflow-hidden rounded-xl bg-white py-3 font-semibold text-brand shadow-lg transition duration-200 hover:-translate-y-0.5 hover:shadow-xl active:translate-y-0 disabled:cursor-not-allowed disabled:opacity-70"
              >
                <span className="absolute inset-0 -translate-x-full bg-gradient-to-r from-transparent via-brand/10 to-transparent transition-transform duration-700 group-hover:translate-x-full" />
                <span className="relative flex items-center justify-center gap-2">
                  {busy ? <Loader2 size={18} className="animate-spin" /> : null}
                  {busy ? "Memproses…" : "Masuk"}
                </span>
              </button>
            </div>
          </form>
        </div>

        <p className="anim-fade-in anim-delay-300 mt-6 text-center text-xs text-indigo-200/80">
          © {new Date().getFullYear()} CBT Web • Akses khusus admin & guru
        </p>
      </div>
    </div>
  );
}
