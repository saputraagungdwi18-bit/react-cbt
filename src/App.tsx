import { useEffect, useRef, useState, type ReactNode } from "react";
import { Routes, Route, Navigate, useNavigate } from "react-router-dom";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "./lib/supabase";
import {
  loadTeacherMenuSettings,
  DEFAULT_SETTINGS,
  type TeacherMenuSettings,
} from "./lib/settings";
import Layout from "./components/Layout";
import LoginPage from "./pages/LoginPage";
import DashboardPage from "./pages/DashboardPage";
import ClassesPage from "./pages/ClassesPage";
import UsersPage from "./pages/UsersPage";
import PengawasanPage from "./pages/PengawasanPage";
import QuestionBankPage from "./pages/QuestionBankPage";
import ExamsPage from "./pages/ExamsPage";
import LiveMonitorPage from "./pages/LiveMonitorPage";
import RecapPage from "./pages/RecapPage";
import SettingsPage from "./pages/SettingsPage";

type Profile = { full_name: string; role: string };

// Rute yang dijaga: guru dialihkan ke Dashboard bila saklar menu sedang mati
function Guarded({
  isAdmin,
  allowed,
  children,
}: {
  isAdmin: boolean;
  allowed: boolean;
  children: ReactNode;
}) {
  if (isAdmin || allowed) return children;
  return <Navigate to="/" replace />;
}

export default function App() {
  const navigate = useNavigate();
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [profileError, setProfileError] = useState<string>("");
  const [teacherMenu, setTeacherMenu] =
    useState<TeacherMenuSettings>(DEFAULT_SETTINGS);
  const hadSession = useRef(false);

  // Pantau sesi login
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      hadSession.current = !!data.session;
      setSession(data.session);
    });

    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
      // Login ulang dari kondisi belum login: langsung ke Dashboard, bukan halaman terakhir
      if (event === "SIGNED_IN" && !hadSession.current) {
        navigate("/", { replace: true });
      }
      hadSession.current = !!s;
      setSession(s);
    });
    return () => sub.subscription.unsubscribe();
  }, [navigate]);

  // Ambil profil setelah login
  useEffect(() => {
    if (!session) {
      setProfile(null);
      setProfileError("");
      return;
    }

    supabase
      .from("profiles")
      .select("full_name, role")
      .eq("id", session.user.id)
      .maybeSingle()
      .then(({ data, error }) => {
        if (error) {
          setProfileError(`Gagal membaca profil: ${error.message}`);
          return;
        }
        if (!data) {
          setProfileError(
            `Belum ada profil untuk akun ${session.user.email} (UID: ${session.user.id}). ` +
              "Tambahkan baris di tabel profiles dengan UID tersebut.",
          );
          return;
        }
        if (!["admin", "teacher"].includes(data.role)) {
          setProfileError(
            `Role akun ini adalah "${data.role}". Harus "admin" atau "teacher".`,
          );
          return;
        }
        setProfileError("");
        setProfile(data as Profile);
      });
  }, [session]);

  // Saklar menu guru: dibaca setelah profil diketahui
  useEffect(() => {
    if (!profile) return;
    loadTeacherMenuSettings().then(setTeacherMenu);
  }, [profile]);

  if (session === undefined) return null;
  if (!session) return <LoginPage />;

  if (profileError) {
    return (
      <div className="grid min-h-screen place-items-center bg-page p-6">
        <div className="max-w-lg rounded-2xl border border-red-200 bg-white p-6 shadow-sm">
          <h2 className="mb-2 text-lg font-semibold text-red-700">
            Akses ditolak
          </h2>
          <p className="mb-4 text-sm text-slate-700">{profileError}</p>
          <button
            onClick={() => supabase.auth.signOut()}
            className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-700"
          >
            Keluar
          </button>
        </div>
      </div>
    );
  }

  if (!profile) return <div className="p-8 text-slate-500">Memuat…</div>;

  const isAdmin = profile.role === "admin";

  return (
    <Layout profile={profile}>
      <Routes>
        <Route path="/" element={<DashboardPage />} />
        <Route
          path="/kelas"
          element={
            <Guarded
              isAdmin={isAdmin}
              allowed={teacherMenu.menu_kelas_ruang_guru}
            >
              <ClassesPage />
            </Guarded>
          }
        />
        <Route
          path="/pengguna"
          element={
            <Guarded isAdmin={isAdmin} allowed={teacherMenu.menu_pengguna_guru}>
              <UsersPage />
            </Guarded>
          }
        />
        <Route
          path="/pengawasan"
          element={
            <Guarded
              isAdmin={isAdmin}
              allowed={teacherMenu.menu_pengawasan_guru}
            >
              <PengawasanPage />
            </Guarded>
          }
        />
        <Route
          path="/bank-soal"
          element={
            <Guarded
              isAdmin={isAdmin}
              allowed={teacherMenu.menu_bank_soal_guru}
            >
              <QuestionBankPage />
            </Guarded>
          }
        />
        <Route
          path="/jadwal"
          element={
            <Guarded isAdmin={isAdmin} allowed={teacherMenu.menu_jadwal_guru}>
              <ExamsPage />
            </Guarded>
          }
        />
        <Route
          path="/monitor"
          element={
            <Guarded isAdmin={isAdmin} allowed={teacherMenu.menu_monitor_guru}>
              <LiveMonitorPage />
            </Guarded>
          }
        />
        <Route path="/rekap" element={<RecapPage />} />
        <Route
          path="/pengaturan"
          element={isAdmin ? <SettingsPage /> : <Navigate to="/" replace />}
        />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Layout>
  );
}
