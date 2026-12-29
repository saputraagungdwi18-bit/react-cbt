import { useEffect, useState } from "react";
import { Card, PageHeader } from "../components/ui";
import { supabase } from "../lib/supabase";
import {
  loadTeacherMenuSettings,
  saveTeacherMenuSetting,
  loadThemeSettings,
  saveThemeSettings,
  type TeacherMenuSettings,
  type ThemeOverride,
  type ThemeRole,
  DEFAULT_SETTINGS,
} from "../lib/settings";

type Msg = { ok: boolean; text: string };
type Key = keyof TeacherMenuSettings;

const ITEMS: { key: Key; title: string; desc: string }[] = [
  {
    key: "menu_kelas_ruang_guru",
    title: "Menu Kelas & Ruang",
    desc: "Guru dapat melihat dan mengelola kelas serta ruang ujian.",
  },
  {
    key: "menu_pengguna_guru",
    title: "Menu Pengguna",
    desc: "Guru dapat melihat daftar siswa dan menambah siswa melalui menu Pengguna.",
  },
  {
    key: "menu_bank_soal_guru",
    title: "Menu Bank Soal",
    desc: "Guru dapat melihat dan mengelola soal untuk mapel yang diajarnya.",
  },
  {
    key: "menu_jadwal_guru",
    title: "Menu Jadwal Ujian",
    desc: "Guru dapat melihat dan membuat jadwal ujian.",
  },
  {
    key: "menu_monitor_guru",
    title: "Menu Live Monitor",
    desc: "Guru dapat memantau siswa yang sedang mengerjakan ujian.",
  },
  {
    key: "menu_pengawasan_guru",
    title: "Menu Pengawasan",
    desc: "Guru dapat melihat daftar hadir dan tanda tangan pengawas.",
  },
];

const DEFAULT_PRIMARY = "#1E2A8A";
const DEFAULT_BG = "#EEF2FB";
const PRIMARY_PRESETS = [
  "#1E2A8A",
  "#1D4ED8",
  "#4F46E5",
  "#0F766E",
  "#047857",
  "#BE123C",
  "#B45309",
  "#334155",
];
const BG_PRESETS = [
  "#EEF2FB",
  "#F3F5FB",
  "#F8FAFC",
  "#F0FDF4",
  "#FFF7ED",
  "#FDF2F8",
];

const isHex = (v: string) => /^#[0-9A-Fa-f]{6}$/.test(v);

// Tombol sekunder: memakai kelas Tailwind agar ikut mode gelap
const ghostBtn =
  "rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-wait disabled:opacity-60";
const primaryBtn =
  "rounded-lg bg-brand px-3.5 py-2 text-sm font-semibold text-white shadow-md shadow-brand/30 transition hover:-translate-y-0.5 disabled:cursor-wait disabled:opacity-60";

// Saklar: warna dan posisi dari kelas Tailwind
function Switch({
  on,
  disabled,
  onClick,
}: {
  on: boolean;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={on ? "Nonaktifkan" : "Aktifkan"}
      disabled={disabled}
      onClick={onClick}
      className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full p-1 transition-colors duration-300 disabled:cursor-wait disabled:opacity-60 ${
        on ? "bg-brand" : "bg-slate-300"
      }`}
    >
      <span
        className={`h-5 w-5 rounded-full bg-white shadow transition-transform duration-300 ${
          on ? "translate-x-5" : "translate-x-0"
        }`}
      />
    </button>
  );
}

// Lingkaran warna: warna contoh tetap berupa nilai hex agar bisa dipilih
function Swatches({
  colors,
  value,
  onPick,
}: {
  colors: string[];
  value: string;
  onPick: (c: string) => void;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      {colors.map((col) => {
        const selected = value.toLowerCase() === col.toLowerCase();
        return (
          <button
            key={col}
            type="button"
            title={col}
            aria-label={col}
            onClick={() => onPick(col)}
            className={`h-7 w-7 rounded-full shadow-sm ring-1 ring-slate-300 transition hover:scale-110 ${
              selected
                ? "ring-2 ring-brand ring-offset-2 ring-offset-white"
                : ""
            }`}
            style={{ background: col }}
          />
        );
      })}
    </div>
  );
}

function ColorField({
  label,
  value,
  presets,
  onChange,
}: {
  label: string;
  value: string;
  presets: string[];
  onChange: (v: string) => void;
}) {
  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm font-semibold text-slate-700">{label}</p>
      <Swatches colors={presets} value={value} onPick={onChange} />
      <div className="flex items-center gap-2.5">
        <input
          type="color"
          value={isHex(value) ? value : DEFAULT_PRIMARY}
          onChange={(e) => onChange(e.target.value)}
          className="h-9 w-11 cursor-pointer rounded-md border-0 bg-transparent p-0"
        />
        <input
          value={value}
          maxLength={7}
          onChange={(e) => onChange(e.target.value)}
          className={`w-28 rounded-lg border bg-white px-2.5 py-2 font-mono text-sm text-slate-800 outline-none transition focus:border-brand ${
            isHex(value) ? "border-slate-300" : "border-red-400"
          }`}
        />
      </div>
    </div>
  );
}

// Pengaturan warna untuk satu peran (guru, siswa, atau splash/login)
function ThemeEditor({
  role,
  title,
  desc,
}: {
  role: ThemeRole;
  title: string;
  desc: string;
}) {
  const [primary, setPrimary] = useState(DEFAULT_PRIMARY);
  const [bg, setBg] = useState(DEFAULT_BG);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<Msg | null>(null);

  useEffect(() => {
    loadThemeSettings(role).then((v) => {
      setPrimary(v.primary ?? DEFAULT_PRIMARY);
      setBg(v.bg ?? DEFAULT_BG);
    });
  }, [role]);

  const save = async (value: ThemeOverride) => {
    setBusy(true);
    setMsg(null);
    const { error } = await saveThemeSettings(role, value);
    setBusy(false);
    if (error) {
      return setMsg({ ok: false, text: "Gagal menyimpan: " + error.message });
    }
    setMsg({
      ok: true,
      text: "Warna disimpan. Berlaku saat aplikasi dibuka ulang.",
    });
  };

  const submit = () => {
    if (!isHex(primary) || !isHex(bg)) {
      return setMsg({ ok: false, text: "Kode warna harus berformat #RRGGBB." });
    }
    save({ primary, bg });
  };

  const reset = () => {
    setPrimary(DEFAULT_PRIMARY);
    setBg(DEFAULT_BG);
    save({});
  };

  const pv = isHex(primary) ? primary : DEFAULT_PRIMARY;
  const bv = isHex(bg) ? bg : DEFAULT_BG;

  return (
    <div className="border-t border-slate-200 py-6 first:border-t-0 first:pt-0">
      <p className="font-semibold text-slate-800">{title}</p>
      <p className="mb-5 mt-0.5 text-sm text-slate-500">{desc}</p>

      <div className="flex flex-wrap items-start gap-8">
        <div className="flex min-w-[260px] flex-col gap-5">
          <ColorField
            label="Warna utama (header dan tombol)"
            value={primary}
            presets={PRIMARY_PRESETS}
            onChange={setPrimary}
          />
          <ColorField
            label="Warna latar"
            value={bg}
            presets={BG_PRESETS}
            onChange={setBg}
          />
          <div className="flex gap-2.5">
            <button
              type="button"
              onClick={submit}
              disabled={busy}
              className={primaryBtn}
            >
              {busy ? "Menyimpan…" : "Simpan Warna"}
            </button>
            <button
              type="button"
              onClick={reset}
              disabled={busy}
              className={ghostBtn}
            >
              Kembalikan Default
            </button>
          </div>
          {msg && (
            <p
              className={`text-sm font-medium ${
                msg.ok ? "text-green-700" : "text-red-600"
              }`}
            >
              {msg.text}
            </p>
          )}
        </div>

        {/* Pratinjau: memakai warna yang dipilih, sengaja tidak ikut mode gelap */}
        <div
          className="w-64 overflow-hidden rounded-2xl border border-slate-200 shadow-sm"
          style={{ background: bv }}
        >
          <div className="px-4 py-3 text-white" style={{ background: pv }}>
            <div className="text-[10px] font-bold uppercase tracking-widest opacity-80">
              CBT SEKOLAH
            </div>
            <div className="mt-0.5 text-sm font-extrabold">{title}</div>
          </div>
          <div className="flex flex-col gap-2 p-3">
            <div className="rounded-xl bg-white px-3 py-2.5 text-xs font-semibold text-slate-800 shadow-sm">
              Contoh kartu dashboard
            </div>
            <div
              className="flex h-8 items-center justify-center rounded-full text-xs font-bold text-white"
              style={{ background: pv }}
            >
              Tombol utama
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

type AdminRow = { id: string; full_name: string; email: string };

// Reset password untuk akun admin (termasuk admin lain)
function AdminPasswords() {
  const [rows, setRows] = useState<AdminRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [result, setResult] = useState<{
    name: string;
    password: string;
  } | null>(null);

  const load = async () => {
    setLoading(true);
    const { data, error } = await supabase.functions.invoke("manage-users", {
      body: { action: "list_admins" },
    });
    setLoading(false);
    if (error || data?.error)
      return setErr(data?.error ?? "Gagal memuat admin.");
    setErr("");
    setRows((data?.users ?? []) as AdminRow[]);
  };

  useEffect(() => {
    load();
  }, []);

  const reset = async (r: AdminRow) => {
    setBusyId(r.id);
    setErr("");
    const { data, error } = await supabase.functions.invoke("manage-users", {
      body: { action: "reset_password", id: r.id },
    });
    setBusyId(null);
    if (error || data?.error) return setErr(data?.error ?? "Reset gagal.");
    setResult({ name: r.full_name, password: data.password });
  };

  return (
    <Card title="Reset Password Admin">
      {err && <p className="mb-3 text-sm font-medium text-red-600">{err}</p>}
      {result && (
        <div className="mb-4 rounded-xl border border-green-200 bg-green-50 px-4 py-3">
          <p className="text-sm text-green-800">
            Password baru untuk {result.name}. Hanya ditampilkan sekali:
          </p>
          <div className="mt-2 flex items-center justify-between gap-3">
            <span className="font-mono text-lg font-bold tracking-wider text-slate-900">
              {result.password}
            </span>
            <button
              onClick={() => navigator.clipboard.writeText(result.password)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Salin
            </button>
          </div>
        </div>
      )}
      {loading ? (
        <p className="text-sm text-slate-500">Memuat…</p>
      ) : (
        <ul className="divide-y divide-slate-200">
          {rows.map((r) => (
            <li
              key={r.id}
              className="flex items-center justify-between gap-4 py-3 first:pt-0"
            >
              <div className="min-w-0">
                <p className="font-semibold text-slate-800">{r.full_name}</p>
                <p className="truncate text-xs text-slate-500">{r.email}</p>
              </div>
              <button
                onClick={() => reset(r)}
                disabled={busyId === r.id}
                className="rounded-lg border border-brand/30 bg-white px-3.5 py-2 text-sm font-semibold text-brand transition hover:bg-slate-50 disabled:cursor-wait disabled:opacity-60"
              >
                {busyId === r.id ? "Memproses…" : "Reset Password"}
              </button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

export default function SettingsPage() {
  const [settings, setSettings] =
    useState<TeacherMenuSettings>(DEFAULT_SETTINGS);
  const [busyKey, setBusyKey] = useState<Key | null>(null);
  const [msg, setMsg] = useState<Msg | null>(null);

  useEffect(() => {
    loadTeacherMenuSettings().then(setSettings);
  }, []);

  const change = async (key: Key) => {
    if (busyKey) return;
    const prev = settings;
    const value = !settings[key];
    setSettings({ ...settings, [key]: value });
    setBusyKey(key);
    setMsg(null);
    const { error } = await saveTeacherMenuSetting(key, value);
    setBusyKey(null);
    if (error) {
      setSettings(prev);
      return setMsg({ ok: false, text: "Gagal menyimpan: " + error.message });
    }
    setMsg({
      ok: true,
      text: value
        ? "Menu diaktifkan untuk guru. Guru perlu memuat ulang halaman agar perubahan terlihat."
        : "Menu disembunyikan untuk guru. Guru perlu memuat ulang halaman agar perubahan terlihat.",
    });
  };

  return (
    <>
      <PageHeader
        title="Pengaturan Sistem"
        subtitle="Atur menu dan warna dashboard mobile. Admin selalu melihat semua menu."
      />

      {msg && (
        <div
          className={`anim-fade-up mb-6 rounded-xl border px-4 py-3 text-sm ${
            msg.ok
              ? "border-green-200 bg-green-50 text-green-800"
              : "border-red-200 bg-red-50 text-red-700"
          }`}
        >
          {msg.text}
        </div>
      )}

      <Card title="Menu untuk Guru">
        <ul className="divide-y divide-slate-200">
          {ITEMS.map((it) => {
            const on = settings[it.key];
            const busy = busyKey === it.key;
            return (
              <li
                key={it.key}
                className="flex items-center justify-between gap-6 py-4 first:pt-0"
              >
                <div className="min-w-0">
                  <p className="font-semibold text-slate-800">{it.title}</p>
                  <p className="mt-0.5 text-sm text-slate-500">{it.desc}</p>
                  <p
                    className={`mt-1 text-xs font-semibold ${
                      on ? "text-green-700" : "text-slate-500"
                    }`}
                  >
                    {on ? "Aktif untuk guru" : "Disembunyikan dari guru"}
                  </p>
                </div>

                <div className="flex shrink-0 items-center gap-3">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => change(it.key)}
                    className={`rounded-lg border bg-white px-3.5 py-2 text-sm font-semibold transition hover:bg-slate-50 disabled:cursor-wait disabled:opacity-60 ${
                      on
                        ? "border-red-200 text-red-700"
                        : "border-brand/30 text-brand"
                    }`}
                  >
                    {busy ? "Menyimpan…" : on ? "Nonaktifkan" : "Aktifkan"}
                  </button>
                  <Switch
                    on={on}
                    disabled={busy}
                    onClick={() => change(it.key)}
                  />
                </div>
              </li>
            );
          })}
        </ul>

        <p className="mt-5 rounded-lg bg-slate-100 px-3 py-2 text-xs text-slate-500">
          Menyembunyikan menu hanya mengatur tampilan dan akses halaman. Hak
          akses data guru tetap dibatasi oleh kelas dan mapel ajarnya.
        </p>
      </Card>

      <div className="h-6" />

      <Card title="Warna Dashboard Mobile">
        <ThemeEditor
          role="guru"
          title="Dashboard Guru"
          desc="Warna header dan tombol di aplikasi mobile guru."
        />
        <ThemeEditor
          role="siswa"
          title="Dashboard Siswa"
          desc="Warna header dan tombol di aplikasi mobile siswa."
        />
        <ThemeEditor
          role="login"
          title="Splash & Halaman Login"
          desc="Warna latar splash screen dan halaman login aplikasi mobile."
        />
      </Card>

      <div className="h-6" />

      <AdminPasswords />
    </>
  );
}
