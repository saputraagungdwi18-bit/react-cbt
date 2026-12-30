import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { NavLink, useLocation } from "react-router-dom";
import {
  LayoutDashboard,
  School,
  UserCog,
  BookOpen,
  CalendarClock,
  Activity,
  ClipboardCheck,
  FileSpreadsheet,
  LogOut,
  Lock,
  Camera,
  MoreVertical,
  X,
  ChevronDown,
  AlertCircle,
  Eye,
  EyeOff,
  Sun,
  Moon,
  Monitor,
  Settings,
  ClipboardList,
} from "lucide-react";
import { supabase } from "../lib/supabase";
import { btnCls, inputCls } from "./ui";
import { getTheme, setTheme, type ThemeMode } from "../lib/theme";
import {
  loadTeacherMenuSettings,
  type TeacherMenuSettings,
  DEFAULT_SETTINGS,
} from "../lib/settings";

type NavItem = {
  to: string;
  label: string;
  icon: typeof LayoutDashboard;
  adminOnly?: boolean;
  teacherKey?: keyof TeacherMenuSettings;
};

const NAV: NavItem[] = [
  { to: "/", label: "Dashboard", icon: LayoutDashboard },
  {
    to: "/kelas",
    label: "Kelas & Ruang",
    icon: School,
    teacherKey: "menu_kelas_ruang_guru",
  },
  {
    to: "/pengguna",
    label: "Pengguna",
    icon: UserCog,
    teacherKey: "menu_pengguna_guru",
  },
  {
    to: "/bank-soal",
    label: "Bank Soal",
    icon: BookOpen,
    teacherKey: "menu_bank_soal_guru",
  },
  {
    to: "/jadwal",
    label: "Jadwal Ujian",
    icon: CalendarClock,
    teacherKey: "menu_jadwal_guru",
  },
  {
    to: "/monitor",
    label: "Live Monitor",
    icon: Activity,
    teacherKey: "menu_monitor_guru",
  },
  { to: "/rekap", label: "Rekap Nilai", icon: FileSpreadsheet },
  {
    to: "/pengawas-ujian",
    label: "Pengawas Ujian",
    icon: ClipboardList,
    adminOnly: true,
  },
];

const TOOLS: NavItem[] = [
  { to: "/pengaturan", label: "Pengaturan", icon: Settings, adminOnly: true },
];

const THEMES: { mode: ThemeMode; label: string; icon: typeof Sun }[] = [
  { mode: "light", label: "Terang", icon: Sun },
  { mode: "dark", label: "Gelap", icon: Moon },
  { mode: "system", label: "Sistem", icon: Monitor },
];

const ROLE_LABEL: Record<string, string> = { admin: "Admin", teacher: "Guru" };

const initials = (name: string) =>
  name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase();

type Toast = { ok: boolean; text: string } | null;
type Modal = null | "password" | "logout";

const itemCls =
  "flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-medium text-slate-700 transition-all duration-200 hover:translate-x-0.5 hover:bg-slate-50 active:scale-[0.98]";

// Menu sidebar dengan penanda aktif berwarna brand yang meluncur ke item yang dipilih
function SidebarNav({ items }: { items: NavItem[] }) {
  const location = useLocation();
  const navRef = useRef<HTMLElement>(null);
  const [ind, setInd] = useState({ top: 0, height: 0, on: false });

  const measure = useCallback(() => {
    const nav = navRef.current;
    if (!nav) return;
    const el = nav.querySelector<HTMLElement>('a[aria-current="page"]');

    // Halaman aktif ada di nav lain (misalnya Tools), matikan penanda di sini
    if (!el) {
      setInd((prev) => (prev.on ? { ...prev, on: false } : prev));
      return;
    }
    // Lewati jika sidebar sedang disembunyikan (display: none)
    if (el.offsetParent === null) return;

    const next = { top: el.offsetTop, height: el.offsetHeight, on: true };
    setInd((prev) =>
      prev.top === next.top && prev.height === next.height && prev.on
        ? prev
        : next,
    );
  }, []);

  useLayoutEffect(() => {
    measure();
  }, [location.pathname, items, measure]);

  // Ukur ulang saat sidebar muncul atau berubah ukuran
  useEffect(() => {
    const nav = navRef.current;
    if (!nav || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => measure());
    ro.observe(nav);
    return () => ro.disconnect();
  }, [measure]);

  return (
    <nav ref={navRef} className="relative flex flex-col gap-1">
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 z-0 rounded-xl bg-brand shadow-lg shadow-brand/30 transition-all duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]"
        style={{ top: ind.top, height: ind.height, opacity: ind.on ? 1 : 0 }}
      />
      {items.map(({ to, label, icon: Icon }) => (
        <NavLink
          key={to}
          to={to}
          end={to === "/"}
          className={({ isActive }) =>
            `nav-item group relative z-10 flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors duration-300 ${
              isActive
                ? "text-white"
                : "text-slate-500 hover:translate-x-1 hover:bg-slate-100 hover:text-slate-800"
            }`
          }
        >
          <Icon
            size={18}
            className="transition-transform duration-300 group-hover:scale-110"
          />
          {label}
        </NavLink>
      ))}
    </nav>
  );
}

// Kerangka modal sederhana untuk ubah password dan konfirmasi keluar
function Overlay({
  onClose,
  children,
}: {
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <div
      className="anim-fade-in fixed inset-0 z-50 grid place-items-center bg-slate-900/40 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div onClick={(e) => e.stopPropagation()}>{children}</div>
    </div>
  );
}

export default function Layout({
  profile,
  children,
}: {
  profile: { full_name: string; role: string };
  children: ReactNode;
}) {
  const location = useLocation();
  const [drawer, setDrawer] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [modal, setModal] = useState<Modal>(null);
  const [userId, setUserId] = useState("");
  const [avatar, setAvatar] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [toast, setToast] = useState<Toast>(null);
  const [pw1, setPw1] = useState("");
  const [pw2, setPw2] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [theme, setThemeState] = useState<ThemeMode>(getTheme());
  const [teacherMenu, setTeacherMenu] =
    useState<TeacherMenuSettings>(DEFAULT_SETTINGS);
  const menuRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const isAdmin = profile.role === "admin";

  const today = new Date().toLocaleDateString("id-ID", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });

  // Tutup drawer dan menu setiap pindah halaman
  useEffect(() => {
    setDrawer(false);
    setMenuOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    (async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) return;
      setUserId(user.id);
      const { data } = await supabase
        .from("profiles")
        .select("avatar_url")
        .eq("id", user.id)
        .maybeSingle();
      setAvatar(data?.avatar_url ?? null);
    })();
    loadTeacherMenuSettings().then(setTeacherMenu);
  }, []);

  // Tutup dropdown saat klik di luar
  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node))
        setMenuOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3200);
    return () => clearTimeout(t);
  }, [toast]);

  // Menu yang terlihat untuk peran ini
  const visible = (items: NavItem[]) =>
    items.filter((item) => {
      if (item.adminOnly && !isAdmin) return false;
      if (!isAdmin && item.teacherKey) return teacherMenu[item.teacherKey];
      return true;
    });
  const mainNav = visible(NAV);
  const toolsNav = visible(TOOLS);

  const chooseTheme = (m: ThemeMode) => {
    setTheme(m);
    setThemeState(m);
  };

  const closeModal = () => {
    if (busy) return;
    setModal(null);
    setErr("");
    setPw1("");
    setPw2("");
    setShowPw(false);
  };

  const uploadAvatar = async (file: File) => {
    if (!file.type.startsWith("image/")) {
      return setToast({ ok: false, text: "File harus berupa gambar." });
    }
    if (file.size > 2 * 1024 * 1024) {
      return setToast({ ok: false, text: "Ukuran foto maksimal 2 MB." });
    }

    setBusy(true);
    const ext = (file.name.split(".").pop() || "jpg").toLowerCase();
    const fileName = `avatar-${Date.now()}.${ext}`;
    const path = `${userId}/${fileName}`;

    const { error: ue } = await supabase.storage
      .from("avatars")
      .upload(path, file, { contentType: file.type, upsert: false });
    if (ue) {
      setBusy(false);
      return setToast({ ok: false, text: "Gagal mengunggah: " + ue.message });
    }

    const { data: pub } = supabase.storage.from("avatars").getPublicUrl(path);
    const { error: pe } = await supabase
      .from("profiles")
      .update({ avatar_url: pub.publicUrl })
      .eq("id", userId);
    if (pe) {
      setBusy(false);
      return setToast({
        ok: false,
        text: "Gagal menyimpan foto: " + pe.message,
      });
    }

    // Hapus foto lama agar penyimpanan tidak menumpuk
    const { data: files } = await supabase.storage.from("avatars").list(userId);
    const old = (files ?? [])
      .filter((f) => f.name !== fileName)
      .map((f) => `${userId}/${f.name}`);
    if (old.length) await supabase.storage.from("avatars").remove(old);

    setAvatar(`${pub.publicUrl}?v=${Date.now()}`);
    setBusy(false);
    setToast({ ok: true, text: "Foto profil berhasil diperbarui." });
  };

  const changePassword = async () => {
    if (pw1.length < 6) return setErr("Password minimal 6 karakter.");
    if (pw1 !== pw2) return setErr("Konfirmasi password tidak sama.");
    setBusy(true);
    setErr("");
    const { error } = await supabase.auth.updateUser({ password: pw1 });
    setBusy(false);
    if (error) return setErr(error.message);
    setModal(null);
    setPw1("");
    setPw2("");
    setShowPw(false);
    setToast({ ok: true, text: "Password berhasil diubah." });
  };

  const logout = () => supabase.auth.signOut();

  const sidebar = (
    <>
      <div className="mb-8 flex items-center gap-3 px-2">
        <div className="grid h-10 w-10 place-items-center rounded-xl bg-brand text-lg font-bold text-white shadow-md shadow-brand/30">
          C
        </div>
        <div>
          <p className="font-bold leading-tight text-slate-900">CBT Sekolah</p>
          <p className="text-xs text-slate-400">
            {isAdmin ? "Panel Admin" : "Panel Guru"}
          </p>
        </div>
      </div>

      <p className="mb-2 px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
        Main
      </p>
      <SidebarNav items={mainNav} />

      {toolsNav.length > 0 && (
        <>
          <p className="mb-2 mt-6 px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Tools
          </p>
          <SidebarNav items={toolsNav} />
        </>
      )}

      <div className="mt-auto rounded-2xl bg-gradient-to-br from-brand-dark via-brand to-indigo-500 p-4 text-white shadow-lg shadow-brand/30">
        <p className="mb-2 text-sm font-semibold">Alur Ujian</p>
        <ol className="list-decimal space-y-1 pl-4 text-xs text-indigo-100">
          <li>Tambah kelas dan ruang</li>
          <li>Tambah siswa dan guru di Pengguna</li>
          <li>Isi bank soal per mapel</li>
          <li>Jadwalkan dan terbitkan ujian</li>
        </ol>
      </div>
    </>
  );

  const avatarEl = avatar ? (
    <img
      src={avatar}
      alt="Foto profil"
      className="h-9 w-9 rounded-full object-cover ring-2 ring-white shadow"
    />
  ) : (
    <div className="grid h-9 w-9 place-items-center rounded-full bg-slate-900 text-xs font-bold text-white">
      {initials(profile.full_name)}
    </div>
  );

  return (
    <div className="min-h-screen bg-page lg:p-5">
      <div className="flex min-h-screen overflow-hidden bg-white lg:min-h-[calc(100vh-2.5rem)] lg:rounded-[28px] lg:shadow-xl lg:ring-1 lg:ring-slate-900/5">
        {/* Sidebar desktop */}
        <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col border-r border-slate-100 px-4 py-6 lg:flex">
          {sidebar}
        </aside>

        {/* Drawer mobile (geser dari kiri) */}
        <div
          className={`fixed inset-0 z-40 lg:hidden ${drawer ? "" : "pointer-events-none"}`}
        >
          <div
            onClick={() => setDrawer(false)}
            className={`absolute inset-0 bg-slate-900/40 backdrop-blur-[2px] transition-opacity duration-300 ${
              drawer ? "opacity-100" : "opacity-0"
            }`}
          />
          <aside
            className={`absolute left-0 top-0 flex h-full w-64 flex-col bg-white px-4 py-6 shadow-2xl transition-transform duration-300 ease-out ${
              drawer ? "translate-x-0" : "-translate-x-full"
            }`}
          >
            <button
              onClick={() => setDrawer(false)}
              className="tap absolute right-3 top-3 grid h-8 w-8 place-items-center rounded-full text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              aria-label="Tutup menu"
            >
              <X size={18} />
            </button>
            {sidebar}
          </aside>
        </div>

        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-30 flex items-center justify-between gap-3 bg-white/90 px-4 py-4 backdrop-blur sm:px-8">
            <div className="flex items-center gap-3">
              <button
                onClick={() => setDrawer(true)}
                className="tap grid h-9 w-9 place-items-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 lg:hidden"
                aria-label="Buka menu"
              >
                <MoreVertical size={18} />
              </button>
              <p className="hidden text-sm text-slate-500 md:block">{today}</p>
            </div>

            <div className="relative" ref={menuRef}>
              <button
                onClick={() => setMenuOpen((v) => !v)}
                aria-haspopup="menu"
                aria-expanded={menuOpen}
                className="tap flex items-center gap-3 rounded-full bg-white py-1.5 pl-1.5 pr-3 shadow-sm ring-1 ring-slate-200 transition hover:shadow-md"
              >
                {avatarEl}
                <span className="hidden text-left sm:block">
                  <span className="block text-sm font-semibold leading-tight text-slate-800">
                    {profile.full_name}
                  </span>
                  <span className="block text-[11px] text-slate-400">
                    {ROLE_LABEL[profile.role] ?? profile.role}
                  </span>
                </span>
                <ChevronDown
                  size={16}
                  className={`text-slate-400 transition-transform duration-300 ${menuOpen ? "rotate-180" : ""}`}
                />
              </button>

              <div
                role="menu"
                className={`absolute right-0 top-full z-40 mt-2 w-64 origin-top-right rounded-2xl border border-slate-200 bg-white p-2 shadow-xl transition duration-200 ${
                  menuOpen
                    ? "visible scale-100 opacity-100"
                    : "invisible scale-95 opacity-0"
                }`}
              >
                <div className="px-3 py-2">
                  <p className="text-sm font-semibold text-slate-800">
                    {profile.full_name}
                  </p>
                  <p className="text-xs text-slate-400">
                    {ROLE_LABEL[profile.role] ?? profile.role}
                  </p>
                </div>
                <div className="my-1 h-px bg-slate-100" />

                {/* Mode tampilan */}
                <div className="px-3 pb-2 pt-1">
                  <p className="mb-2 text-xs font-semibold text-slate-500">
                    Tampilan
                  </p>
                  <div className="grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1">
                    {THEMES.map(({ mode, label, icon: Icon }) => (
                      <button
                        key={mode}
                        role="menuitemradio"
                        aria-checked={theme === mode}
                        onClick={() => chooseTheme(mode)}
                        className={`tap flex flex-col items-center gap-1 rounded-lg py-1.5 text-[11px] font-semibold transition ${
                          theme === mode
                            ? "bg-white text-brand shadow-sm"
                            : "text-slate-500 hover:text-slate-700"
                        }`}
                      >
                        <Icon size={15} />
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="my-1 h-px bg-slate-100" />
                <button
                  role="menuitem"
                  className={itemCls}
                  onClick={() => {
                    setMenuOpen(false);
                    fileRef.current?.click();
                  }}
                >
                  <Camera size={16} className="text-brand" /> Ubah Foto Profil
                </button>
                <button
                  role="menuitem"
                  className={itemCls}
                  onClick={() => {
                    setMenuOpen(false);
                    setModal("password");
                  }}
                >
                  <Lock size={16} className="text-brand" /> Ubah Password
                </button>
                <div className="my-1 h-px bg-slate-100" />
                <button
                  role="menuitem"
                  className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-medium text-red-600 transition-all duration-200 hover:translate-x-0.5 hover:bg-red-50 active:scale-[0.98]"
                  onClick={() => {
                    setMenuOpen(false);
                    setModal("logout");
                  }}
                >
                  <LogOut size={16} /> Keluar
                </button>
              </div>

              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = "";
                  if (f) uploadAvatar(f);
                }}
              />
            </div>
          </header>

          <main className="flex-1 bg-slate-50/70 p-4 sm:p-6 lg:p-8">
            <div key={location.pathname} className="anim-page">
              {children}
            </div>
          </main>
        </div>
      </div>

      {/* ===== Modal Ubah Password ===== */}
      {modal === "password" && (
        <Overlay onClose={closeModal}>
          <div className="anim-fade-up w-full max-w-md overflow-hidden rounded-3xl bg-white shadow-2xl">
            <div className="bg-gradient-to-br from-brand-dark via-brand to-indigo-500 px-6 pb-6 pt-5 text-white">
              <p className="text-xs font-semibold uppercase tracking-wider text-indigo-100">
                Keamanan Akun
              </p>
              <h2 className="mt-1 text-xl font-bold">Ubah Password</h2>
              <p className="mt-1 text-sm text-indigo-100">
                Password baru berlaku untuk akun Anda saat ini.
              </p>
            </div>
            <div className="space-y-4 px-6 py-6">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-500">
                  Password baru
                </label>
                <div className="relative">
                  <input
                    type={showPw ? "text" : "password"}
                    autoComplete="new-password"
                    className={inputCls + " pr-11"}
                    placeholder="Minimal 6 karakter"
                    value={pw1}
                    onChange={(e) => setPw1(e.target.value)}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPw((v) => !v)}
                    className="tap absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                    aria-label={showPw ? "Sembunyikan" : "Tampilkan"}
                  >
                    {showPw ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-500">
                  Ulangi password baru
                </label>
                <input
                  type={showPw ? "text" : "password"}
                  autoComplete="new-password"
                  className={inputCls}
                  value={pw2}
                  onChange={(e) => setPw2(e.target.value)}
                />
              </div>
              {err && (
                <div className="anim-shake flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                  <AlertCircle size={16} className="shrink-0" />
                  {err}
                </div>
              )}
            </div>
            <div className="flex justify-end gap-2 border-t border-slate-100 bg-slate-50/70 px-6 py-4">
              <button
                className={btnCls("ghost")}
                onClick={closeModal}
                disabled={busy}
              >
                Batal
              </button>
              <button
                className={btnCls()}
                onClick={changePassword}
                disabled={busy}
              >
                {busy ? "Menyimpan…" : "Simpan Password"}
              </button>
            </div>
          </div>
        </Overlay>
      )}

      {/* ===== Konfirmasi Keluar ===== */}
      {modal === "logout" && (
        <Overlay onClose={closeModal}>
          <div className="anim-fade-up w-full max-w-sm rounded-3xl bg-white p-6 shadow-2xl">
            <div className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-red-50 text-red-600">
              <LogOut size={24} />
            </div>
            <h2 className="mt-4 text-center text-lg font-bold text-slate-900">
              Keluar dari akun?
            </h2>
            <p className="mt-1 text-center text-sm text-slate-500">
              Anda perlu login kembali untuk mengakses panel ini.
            </p>
            <div className="mt-6 grid grid-cols-2 gap-2">
              <button className={btnCls("ghost")} onClick={closeModal}>
                Batal
              </button>
              <button className={btnCls("danger")} onClick={logout}>
                Ya, Keluar
              </button>
            </div>
          </div>
        </Overlay>
      )}

      {/* ===== Notifikasi ===== */}
      {toast && (
        <div
          className={`anim-fade-up fixed bottom-6 right-6 z-[60] flex items-center gap-2 rounded-xl px-4 py-3 text-sm font-medium text-white shadow-xl ${
            toast.ok ? "bg-slate-900" : "bg-red-600"
          }`}
        >
          {toast.text}
        </div>
      )}
    </div>
  );
}
