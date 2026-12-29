import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  Activity,
  BookOpen,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock,
  Plus,
  Users,
} from "lucide-react";
import { supabase } from "../lib/supabase";
import { Card, Badge, btnCls } from "../components/ui";
import { loadTeacherMenuSettings } from "../lib/settings";

type Tone = "slate" | "green" | "yellow" | "blue" | "red";
type ExamRow = {
  id: string;
  title: string;
  status: string;
  start_at: string;
  end_at: string;
  classes: { name: string } | null;
};
type LiveAtt = {
  id: string;
  started_at: string;
  profiles: { full_name: string } | null;
  exams: { title: string } | null;
};
type Sub = {
  id: string;
  submitted_at: string;
  score: number | null;
  profiles: { full_name: string } | null;
  exams: { title: string } | null;
};

const MONTHS = 6;
const FILTERS = [
  "Semua",
  "Draf",
  "Terjadwal",
  "Berlangsung",
  "Selesai",
  "Ditutup",
] as const;
type Filter = (typeof FILTERS)[number];
const DAYS = ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"];

const statusOf = (x: ExamRow): { label: string; tone: Tone } => {
  if (x.status === "draft") return { label: "Draf", tone: "slate" };
  if (x.status === "closed") return { label: "Ditutup", tone: "red" };
  const now = Date.now();
  if (now < Date.parse(x.start_at))
    return { label: "Terjadwal", tone: "yellow" };
  if (now <= Date.parse(x.end_at))
    return { label: "Berlangsung", tone: "green" };
  return { label: "Selesai", tone: "blue" };
};

const initials = (name: string) =>
  name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase();

const fmt = (iso: string) =>
  new Date(iso).toLocaleString("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

const jam = (iso: string) =>
  new Date(iso).toLocaleTimeString("id-ID", {
    hour: "2-digit",
    minute: "2-digit",
  });

const greeting = () => {
  const h = new Date().getHours();
  if (h < 11) return "Pagi";
  if (h < 15) return "Siang";
  if (h < 18) return "Sore";
  return "Malam";
};

// Angka yang naik bertahap ke nilai baru (ease-out)
function useCountUp(value: number, duration = 900) {
  const [display, setDisplay] = useState(value);
  const fromRef = useRef(value);

  useEffect(() => {
    const from = fromRef.current;
    if (from === value) return;
    const start = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      const v = Math.round(from + (value - from) * eased);
      fromRef.current = from + (value - from) * eased;
      setDisplay(v);
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, duration]);

  return display;
}

// Kalender bulanan dengan penanda tanggal yang punya jadwal ujian
function MiniCalendar({
  month,
  onMove,
  marks,
}: {
  month: Date;
  onMove: (delta: number) => void;
  marks: Set<string>;
}) {
  const first = new Date(month.getFullYear(), month.getMonth(), 1);
  const days = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const today = new Date();
  const cells: (number | null)[] = [
    ...Array(first.getDay()).fill(null),
    ...Array.from({ length: days }, (_, i) => i + 1),
  ];

  return (
    <div>
      <div className="mb-3 flex items-center justify-between">
        <p className="text-sm font-semibold text-slate-800">
          {month.toLocaleDateString("id-ID", {
            month: "long",
            year: "numeric",
          })}
        </p>
        <div className="flex gap-1">
          <button
            onClick={() => onMove(-1)}
            className="tap grid h-7 w-7 place-items-center rounded-full text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
            aria-label="Bulan sebelumnya"
          >
            <ChevronLeft size={16} />
          </button>
          <button
            onClick={() => onMove(1)}
            className="tap grid h-7 w-7 place-items-center rounded-full text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
            aria-label="Bulan berikutnya"
          >
            <ChevronRight size={16} />
          </button>
        </div>
      </div>
      <div className="grid grid-cols-7 gap-y-1 text-center text-[11px]">
        {DAYS.map((d) => (
          <span key={d} className="pb-1 font-medium text-slate-400">
            {d}
          </span>
        ))}
        {cells.map((d, i) => {
          if (d === null) return <span key={`e${i}`} />;
          const isToday =
            d === today.getDate() &&
            month.getMonth() === today.getMonth() &&
            month.getFullYear() === today.getFullYear();
          const key = `${month.getFullYear()}-${month.getMonth()}-${d}`;
          return (
            <div key={key} className="relative flex flex-col items-center">
              <span
                className={`grid h-7 w-7 place-items-center rounded-full text-xs transition ${
                  isToday
                    ? "bg-brand font-bold text-white shadow-md shadow-brand/40"
                    : "text-slate-700 hover:bg-slate-100"
                }`}
              >
                {d}
              </span>
              {marks.has(key) && !isToday && (
                <span className="absolute bottom-0 h-1 w-1 rounded-full bg-brand" />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default function DashboardPage() {
  const [counts, setCounts] = useState({
    students: 0,
    bank: 0,
    exams: 0,
    live: 0,
  });
  const [exams, setExams] = useState<ExamRow[]>([]);
  const [liveAtts, setLiveAtts] = useState<LiveAtt[]>([]);
  const [subs, setSubs] = useState<Sub[]>([]);
  const [monthly, setMonthly] = useState<
    { key: string; label: string; count: number }[]
  >([]);
  const [filter, setFilter] = useState<Filter>("Semua");
  const [profile, setProfile] = useState({ name: "", avatar: "" });
  const [menu, setMenu] = useState({ jadwal: true, monitor: true });
  const [calMonth, setCalMonth] = useState(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });

  // Profil pengguna dan saklar menu guru
  useEffect(() => {
    (async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) return;
      const { data: p } = await supabase
        .from("profiles")
        .select("role,full_name,avatar_url")
        .eq("id", user.id)
        .maybeSingle();
      setProfile({
        name: p?.full_name ?? "",
        avatar: p?.avatar_url ?? "",
      });
      if (p?.role !== "teacher") return;
      const s = await loadTeacherMenuSettings();
      setMenu({ jadwal: s.menu_jadwal_guru, monitor: s.menu_monitor_guru });
    })();
  }, []);

  // Data dashboard
  useEffect(() => {
    (async () => {
      const since = new Date();
      since.setDate(1);
      since.setHours(0, 0, 0, 0);
      since.setMonth(since.getMonth() - (MONTHS - 1));

      const [a, b, c, d, e, f, g, h] = await Promise.all([
        supabase
          .from("profiles")
          .select("*", { count: "exact", head: true })
          .eq("role", "student"),
        supabase
          .from("bank_questions")
          .select("*", { count: "exact", head: true }),
        supabase.from("exams").select("*", { count: "exact", head: true }),
        supabase
          .from("exam_attempts")
          .select("*", { count: "exact", head: true })
          .eq("status", "in_progress"),
        supabase
          .from("exams")
          .select("id,title,status,start_at,end_at,classes(name)")
          .order("start_at", { ascending: false })
          .limit(40),
        supabase
          .from("exam_attempts")
          .select("submitted_at")
          .eq("status", "submitted")
          .gte("submitted_at", since.toISOString()),
        supabase
          .from("exam_attempts")
          .select("id,started_at,profiles(full_name),exams(title)")
          .eq("status", "in_progress")
          .order("started_at", { ascending: false })
          .limit(5),
        supabase
          .from("exam_attempts")
          .select("id,submitted_at,score,profiles(full_name),exams(title)")
          .eq("status", "submitted")
          .order("submitted_at", { ascending: false })
          .limit(6),
      ]);

      setCounts({
        students: a.count ?? 0,
        bank: b.count ?? 0,
        exams: c.count ?? 0,
        live: d.count ?? 0,
      });
      setExams((e.data ?? []) as unknown as ExamRow[]);
      setLiveAtts((g.data ?? []) as unknown as LiveAtt[]);
      setSubs((h.data ?? []) as unknown as Sub[]);

      // Pengumpulan per bulan (6 bulan terakhir)
      const buckets = Array.from({ length: MONTHS }, (_, i) => {
        const d0 = new Date(since);
        d0.setMonth(since.getMonth() + i);
        return {
          key: `${d0.getFullYear()}-${d0.getMonth()}`,
          label: d0.toLocaleDateString("id-ID", { month: "short" }),
          count: 0,
        };
      });
      ((f.data ?? []) as { submitted_at: string }[]).forEach((r) => {
        const x = new Date(r.submitted_at);
        const bucket = buckets.find(
          (bk) => bk.key === `${x.getFullYear()}-${x.getMonth()}`,
        );
        if (bucket) bucket.count++;
      });
      setMonthly(buckets);
    })();
  }, []);

  const shownExams = exams.filter(
    (x) => filter === "Semua" || statusOf(x).label === filter,
  );
  const upcoming = exams
    .filter((x) => Date.parse(x.start_at) >= Date.now() && x.status !== "draft")
    .sort((a, b) => Date.parse(a.start_at) - Date.parse(b.start_at))
    .slice(0, 3);

  const maxCount = Math.max(1, ...monthly.map((m) => m.count));
  const totalSix = monthly.reduce((sum, m) => sum + m.count, 0);
  const thisMonth = monthly[monthly.length - 1]?.count ?? 0;
  const totalShown = useCountUp(totalSix);
  const thisShown = useCountUp(thisMonth);

  // Tanggal yang punya jadwal ujian, untuk penanda di kalender
  const marks = new Set(
    exams.map((x) => {
      const d = new Date(x.start_at);
      return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
    }),
  );

  const moveMonth = (delta: number) =>
    setCalMonth((m) => new Date(m.getFullYear(), m.getMonth() + delta, 1));

  const summary = [
    {
      label: "Siswa Terdaftar",
      value: counts.students,
      hint: "akun siswa aktif",
      icon: Users,
    },
    {
      label: "Bank Soal",
      value: counts.bank,
      hint: "soal tersimpan per mapel",
      icon: BookOpen,
    },
    {
      label: "Jadwal Ujian",
      value: counts.exams,
      hint: "semua ujian",
      icon: CalendarDays,
    },
  ];

  return (
    <div className="space-y-6">
      {/* Salam dan profil */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          {profile.avatar ? (
            <img
              src={profile.avatar}
              alt="Foto profil"
              className="h-14 w-14 rounded-full object-cover ring-4 ring-brand/10"
            />
          ) : (
            <div className="grid h-14 w-14 place-items-center rounded-full bg-brand/10 text-lg font-bold text-brand ring-4 ring-brand/5">
              {initials(profile.name || "?")}
            </div>
          )}
          <div>
            <h1 className="text-2xl font-bold text-slate-900">
              Selamat {greeting()}
              {profile.name ? `, ${profile.name.split(" ")[0]}` : ""}!
            </h1>
            <p className="text-sm text-slate-500">
              Ringkasan aktivitas ujian sekolah
            </p>
          </div>
        </div>
        {menu.jadwal && (
          <Link to="/jadwal" className={btnCls()}>
            <Plus size={16} /> Ujian Baru
          </Link>
        )}
      </div>

      <div className="grid gap-6 xl:grid-cols-12">
        {/* Kolom kiri */}
        <div className="space-y-6 xl:col-span-8">
          {/* Ringkasan berwarna */}
          <div className="grid gap-4 rounded-2xl bg-gradient-to-br from-brand-dark via-brand to-indigo-500 p-6 text-white shadow-lg shadow-brand/30 sm:grid-cols-3">
            {summary.map((s) => {
              const Icon = s.icon;
              return (
                <div key={s.label} className="flex items-center gap-4">
                  <div className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-white/15 backdrop-blur">
                    <Icon size={20} />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs text-indigo-100">{s.label}</p>
                    <p className="text-2xl font-bold">{s.value}</p>
                    <p className="truncate text-[11px] text-indigo-100/80">
                      {s.hint}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Grafik pengumpulan */}
          <Card
            title="Pengumpulan Ujian"
            action={
              <span className="text-xs text-slate-400">6 bulan terakhir</span>
            }
          >
            <div className="mb-6 flex flex-wrap gap-10">
              <div>
                <p className="text-xs text-slate-500">Total pengumpulan</p>
                <p className="text-3xl font-bold text-slate-900">
                  {totalShown}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Bulan ini</p>
                <p className="text-3xl font-bold text-brand">{thisShown}</p>
              </div>
            </div>

            <div className="flex h-56 items-end justify-between gap-3">
              {monthly.map((m, i) => {
                const isNow = i === monthly.length - 1;
                const height = Math.max(
                  8,
                  Math.round((m.count / maxCount) * 170),
                );
                return (
                  <div
                    key={m.key}
                    className="flex h-full flex-1 flex-col items-center justify-end gap-2"
                  >
                    <span
                      className={`rounded-md px-1.5 text-xs font-semibold ${
                        isNow ? "bg-brand text-white" : "text-slate-500"
                      }`}
                    >
                      {m.count}
                    </span>
                    <div
                      title={`${m.count} pengumpulan`}
                      style={{
                        height: `${height}px`,
                        animationDelay: `${i * 90}ms`,
                      }}
                      className={`anim-bar w-10 rounded-2xl transition-[height,background-color,transform] duration-700 ease-out hover:-translate-y-1 ${
                        isNow
                          ? "bg-brand shadow-lg shadow-brand/30"
                          : "bg-brand/15 hover:bg-brand/30"
                      }`}
                    />
                    <span className="text-xs text-slate-400">{m.label}</span>
                  </div>
                );
              })}
            </div>
          </Card>

          {/* Tabel ujian */}
          <Card
            title="Ujian Terbaru"
            action={
              <select
                value={filter}
                onChange={(e) => setFilter(e.target.value as Filter)}
                className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-700 outline-none transition focus:border-brand"
              >
                {FILTERS.map((f) => (
                  <option key={f} value={f}>
                    {f}
                  </option>
                ))}
              </select>
            }
          >
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="border-b border-slate-100 text-left text-xs text-slate-400">
                  <tr>
                    <th className="pb-3 font-medium">Ujian</th>
                    <th className="pb-3 font-medium">Status</th>
                    <th className="pb-3 font-medium">Tanggal</th>
                    <th className="pb-3 font-medium">Kelas</th>
                  </tr>
                </thead>
                <tbody>
                  {shownExams.slice(0, 6).map((x) => {
                    const st = statusOf(x);
                    return (
                      <tr
                        key={x.id}
                        className="border-b border-slate-50 transition last:border-0 hover:bg-slate-50/80"
                      >
                        <td className="py-3">
                          <p className="font-semibold text-slate-800">
                            {x.title}
                          </p>
                          <p className="font-mono text-[11px] text-slate-400">
                            UJ-{x.id.slice(0, 6).toUpperCase()}
                          </p>
                        </td>
                        <td className="py-3">
                          <Badge tone={st.tone}>{st.label}</Badge>
                        </td>
                        <td className="py-3 text-slate-600">
                          {fmt(x.start_at)}
                        </td>
                        <td className="py-3 text-slate-600">
                          {x.classes?.name ?? "-"}
                        </td>
                      </tr>
                    );
                  })}
                  {shownExams.length === 0 && (
                    <tr>
                      <td
                        colSpan={4}
                        className="py-8 text-center text-slate-400"
                      >
                        Belum ada ujian pada filter ini.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            <p className="mt-4 text-xs text-slate-400">
              Menampilkan {Math.min(6, shownExams.length)} dari{" "}
              {shownExams.length} ujian
            </p>
          </Card>
        </div>

        {/* Kolom kanan */}
        <div className="space-y-6 xl:col-span-4">
          <Card>
            <MiniCalendar month={calMonth} onMove={moveMonth} marks={marks} />
          </Card>

          {menu.jadwal && (
            <div className="rounded-2xl border border-brand/20 bg-brand/5 p-5">
              <p className="text-xs font-semibold uppercase tracking-wider text-brand">
                Jadwal baru
              </p>
              <p className="mt-1 text-lg font-bold leading-snug text-slate-900">
                Terbitkan ujian untuk kelas Anda
              </p>
              <Link
                to="/jadwal"
                className="mt-4 inline-flex items-center gap-2 rounded-xl bg-brand px-4 py-2 text-sm font-semibold text-white shadow-md shadow-brand/30 transition hover:-translate-y-0.5 hover:shadow-lg"
              >
                Buat Ujian <ChevronRight size={16} />
              </Link>
            </div>
          )}

          <Card
            title="Ujian Mendatang"
            action={<CalendarDays size={16} className="text-slate-400" />}
          >
            {upcoming.length === 0 ? (
              <p className="py-4 text-center text-sm text-slate-400">
                Belum ada ujian yang dijadwalkan.
              </p>
            ) : (
              <ul className="space-y-4">
                {upcoming.map((x) => {
                  const st = statusOf(x);
                  return (
                    <li key={x.id} className="flex items-center gap-3">
                      <div className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-brand/10 text-brand">
                        <Clock size={18} />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-slate-800">
                          {x.title}
                        </p>
                        <p className="truncate text-xs text-slate-500">
                          {x.classes?.name ?? "-"} • {jam(x.start_at)}
                        </p>
                      </div>
                      <Badge tone={st.tone}>{st.label}</Badge>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>

          <Card
            title="Sedang Mengerjakan"
            action={
              menu.monitor ? (
                <Link
                  to="/monitor"
                  className="text-xs font-semibold text-brand hover:underline"
                >
                  Buka Monitor
                </Link>
              ) : null
            }
          >
            <div className="mb-4 flex items-center gap-3">
              <span className="relative flex h-2.5 w-2.5">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-green-400 opacity-75" />
                <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-green-500" />
              </span>
              <p className="text-3xl font-bold text-slate-900">{counts.live}</p>
              <p className="text-xs text-slate-400">siswa aktif</p>
            </div>
            <ul className="space-y-3">
              {liveAtts.map((x) => (
                <li key={x.id} className="flex items-center gap-3">
                  <div className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-brand/10 text-xs font-bold text-brand">
                    {initials(x.profiles?.full_name ?? "?")}
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-slate-800">
                      {x.profiles?.full_name ?? "-"}
                    </p>
                    <p className="truncate text-xs text-slate-500">
                      {x.exams?.title ?? "-"} • {jam(x.started_at)}
                    </p>
                  </div>
                </li>
              ))}
              {liveAtts.length === 0 && (
                <li className="py-4 text-center text-sm text-slate-400">
                  Belum ada siswa yang mengerjakan.
                </li>
              )}
            </ul>
          </Card>

          <Card
            title="Pengumpulan Terbaru"
            action={<Activity size={16} className="text-slate-400" />}
          >
            <ul className="space-y-4">
              {subs.map((x) => (
                <li key={x.id} className="flex items-start gap-3">
                  <div className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-slate-900 text-xs font-bold text-white">
                    {initials(x.profiles?.full_name ?? "?")}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-slate-800">
                      {x.profiles?.full_name ?? "-"}
                    </p>
                    <p className="truncate text-xs text-slate-500">
                      mengumpulkan {x.exams?.title ?? "-"}
                    </p>
                    <p className="text-[11px] text-slate-400">
                      {fmt(x.submitted_at)}
                    </p>
                  </div>
                  {x.score != null && (
                    <Badge tone="blue">Nilai {x.score}</Badge>
                  )}
                </li>
              ))}
              {subs.length === 0 && (
                <li className="py-6 text-center text-sm text-slate-400">
                  Belum ada pengumpulan.
                </li>
              )}
            </ul>
          </Card>
        </div>
      </div>
    </div>
  );
}
