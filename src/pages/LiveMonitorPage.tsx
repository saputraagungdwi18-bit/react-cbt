import { useCallback, useEffect, useState } from "react";
import { supabase } from "../lib/supabase";
import { Card, PageHeader, Badge, btnCls, inputCls } from "../components/ui";

type Row = {
  attempt_id: string;
  student_name: string;
  nis: string;
  status: string;
  answered: number;
  flagged: number;
  background_count: number;
  last_sync: string | null;
  submitted_at: string | null;
};

type ExamOpt = {
  id: string;
  title: string;
  status: string;
  score_published: boolean;
  show_score_to_student: boolean;
  created_by: string | null;
  classes: { name: string } | null;
};

type Msg = { ok: boolean; text: string };
type LockedRow = { id: string; name: string; nis: string; leave: number };
export default function LiveMonitorPage() {
  const [, setUserId] = useState("");
  const [isAdmin, setIsAdmin] = useState(false);
  const [ready, setReady] = useState(false);
  const [exams, setExams] = useState<ExamOpt[]>([]);
  const [examId, setExamId] = useState("");
  const [rows, setRows] = useState<Row[]>([]);
  const [total, setTotal] = useState(0);
  const [msg, setMsg] = useState<Msg | null>(null);
  const [lockedRows, setLockedRows] = useState<LockedRow[]>([]);

  // Admin melihat semua ujian. Guru hanya melihat ujian yang dibuatnya sendiri.
  const loadExams = useCallback(async () => {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    const uid = user?.id ?? "";
    const { data: prof } = await supabase
      .from("profiles")
      .select("role")
      .eq("id", uid)
      .maybeSingle();
    const admin = prof?.role === "admin";

    const { data } = await supabase
      .from("exams")
      .select(
        "id,title,status,score_published,show_score_to_student,created_by,classes(name)",
      )
      .order("start_at", { ascending: false });

    const list = ((data ?? []) as unknown as ExamOpt[]).filter(
      (x) => admin || x.created_by === uid,
    );

    setUserId(uid);
    setIsAdmin(admin);
    setExams(list);
    setExamId((prev) =>
      list.some((x) => x.id === prev) ? prev : (list[0]?.id ?? ""),
    );
    setReady(true);
  }, []);

  useEffect(() => {
    loadExams();
  }, [loadExams]);

  const load = useCallback(async () => {
    if (!examId) return;
    const { data, error } = await supabase.rpc("exam_live_status", {
      p_exam_id: examId,
    });
    if (error)
      return setMsg({
        ok: false,
        text: "Tidak bisa memuat data: " + error.message,
      });
    setRows((data ?? []) as Row[]);

    // Siswa yang terkunci karena keluar layar 3 kali
    const { data: lk } = await supabase
      .from("exam_attempts")
      .select("id,leave_count,profiles(full_name,nis)")
      .eq("exam_id", examId)
      .eq("status", "locked");
    setLockedRows(
      ((lk ?? []) as any[]).map((x) => ({
        id: x.id,
        name: x.profiles?.full_name ?? "-",
        nis: x.profiles?.nis ?? "-",
        leave: x.leave_count ?? 0,
      })),
    );
  }, [examId]);

  const unlock = async (id: string, name: string) => {
    if (
      !confirm(
        `Buka akses ujian untuk ${name}? Hitungan keluar layar akan direset.`,
      )
    )
      return;
    const { error } = await supabase.rpc("unlock_attempt", {
      p_attempt_id: id,
    });
    if (error)
      return setMsg({
        ok: false,
        text: "Gagal membuka akses: " + error.message,
      });
    setMsg({ ok: true, text: `Akses ujian ${name} dibuka.` });
    load();
  };

  // Realtime: perubahan attempt, jawaban, atau log keluar memicu muat ulang
  useEffect(() => {
    if (!examId) return;
    supabase
      .from("questions")
      .select("*", { count: "exact", head: true })
      .eq("exam_id", examId)
      .then(({ count }) => setTotal(count ?? 0));
    load();

    const ch = supabase
      .channel("live-" + examId)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "exam_attempts" },
        load,
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "attempt_answers" },
        load,
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "proctor_events" },
        load,
      )
      .subscribe();

    return () => {
      supabase.removeChannel(ch);
    };
  }, [examId, load]);

  const current = exams.find((x) => x.id === examId);
  const working = rows.filter((r) => r.status === "in_progress").length;
  const done = rows.filter((r) => r.status === "submitted").length;
  const withLeave = rows.filter((r) => r.background_count > 0).length;

  // Akhiri sesi: tutup ujian, kumpulkan otomatis siswa yang masih mengerjakan
  const endSession = async () => {
    const ok = confirm(
      "Akhiri sesi ujian ini?\n\n" +
        "• Ujian ditutup untuk semua siswa.\n" +
        "• Siswa yang masih mengerjakan akan dikumpulkan otomatis dengan jawaban yang sudah tersimpan.\n" +
        '• Nilai ditampilkan sesuai pengaturan "Izinkan siswa melihat nilai" dan status Umumkan/Sembunyikan.',
    );
    if (!ok) return;

    const { data, error } = await supabase.rpc("close_exam_session", {
      p_exam_id: examId,
    });
    if (error) return setMsg({ ok: false, text: "Gagal: " + error.message });

    setMsg({
      ok: true,
      text: `Sesi diakhiri. ${data} siswa dikumpulkan otomatis.`,
    });
    loadExams();
    load();
  };

  // Umumkan / sembunyikan nilai (berlaku juga untuk siswa yang sudah mengumpulkan)
  const togglePublish = async () => {
    if (!current) return;
    const next = !current.score_published;
    const text = next
      ? 'Umumkan nilai? Siswa yang sudah mengumpulkan akan melihat nilainya jika opsi "Izinkan siswa melihat nilai" aktif.'
      : "Sembunyikan nilai? Siswa tidak akan melihat nilai sampai diumumkan kembali.";
    if (!confirm(text)) return;

    const { error } = await supabase
      .from("exams")
      .update({ score_published: next })
      .eq("id", examId);
    if (error) return setMsg({ ok: false, text: "Gagal: " + error.message });

    setMsg({
      ok: true,
      text: next ? "Nilai diumumkan." : "Nilai disembunyikan.",
    });
    loadExams();
  };

  const statusLabel =
    current?.status === "published"
      ? "Berlangsung"
      : current?.status === "closed"
        ? "Sesi diakhiri"
        : (current?.status ?? "-");

  const noExam = ready && exams.length === 0;

  return (
    <>
      <PageHeader
        title="Live Monitoring"
        subtitle={
          isAdmin
            ? "Pantau progres dan pelanggaran siswa secara real-time"
            : "Pantau progres siswa pada ujian yang Anda buat"
        }
        actions={
          !noExam && (
            <div className="flex flex-wrap gap-2">
              <select
                className={inputCls + " w-80"}
                value={examId}
                onChange={(e) => setExamId(e.target.value)}
              >
                {exams.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.title} — {x.classes?.name ?? "-"}
                  </option>
                ))}
              </select>
              <button
                className={btnCls("ghost")}
                onClick={load}
                disabled={!current}
              >
                Refresh
              </button>
              <button
                className={btnCls("ghost")}
                onClick={togglePublish}
                disabled={!current}
              >
                {current?.score_published
                  ? "Sembunyikan Nilai"
                  : "Umumkan Nilai"}
              </button>
              <button
                className={btnCls("danger")}
                onClick={endSession}
                disabled={!current || current.status === "closed"}
              >
                Akhiri Sesi
              </button>
            </div>
          )
        }
      />

      {msg && (
        <div
          className={`anim-fade-up mb-6 rounded-lg border px-4 py-3 text-sm ${
            msg.ok
              ? "border-green-200 bg-green-50 text-green-800"
              : "border-red-200 bg-red-50 text-red-700"
          }`}
        >
          {msg.text}
        </div>
      )}

      {noExam ? (
        <Card>
          <div className="py-10 text-center">
            <p className="font-semibold text-slate-700">
              Belum ada ujian yang bisa dipantau
            </p>
            <p className="mt-2 text-sm text-slate-500">
              Live Monitor hanya menampilkan ujian yang Anda buat sendiri di
              menu Jadwal Ujian.
            </p>
          </div>
        </Card>
      ) : (
        <>
          <div className="mb-6 flex flex-wrap items-center gap-2 text-sm text-slate-500">
            <span>Status ujian:</span>
            <Badge
              tone={
                current?.status === "published"
                  ? "green"
                  : current?.status === "closed"
                    ? "red"
                    : "slate"
              }
            >
              {statusLabel}
            </Badge>
            {current?.show_score_to_student ? (
              current?.score_published ? (
                <Badge tone="blue">Nilai tampil untuk siswa</Badge>
              ) : (
                <Badge tone="yellow">Nilai disembunyikan</Badge>
              )
            ) : (
              <Badge tone="slate">Nilai tidak diizinkan</Badge>
            )}
          </div>

          <div className="mb-6 grid gap-4 sm:grid-cols-3">
            <div className="rounded-2xl border border-indigo-100 bg-indigo-50 p-5 shadow-sm">
              <p className="text-sm font-medium text-indigo-700">Mengerjakan</p>
              <p className="mt-1 text-3xl font-bold text-slate-900">
                {working}
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-5">
              <p className="text-sm text-slate-500">Selesai</p>
              <p className="mt-1 text-3xl font-bold text-slate-900">{done}</p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-5">
              <p className="text-sm text-slate-500">Pernah keluar aplikasi</p>
              <p className="mt-1 text-3xl font-bold text-red-600">
                {withLeave}
              </p>
            </div>
          </div>

          {lockedRows.length > 0 && (
            <Card title={`Siswa terkunci (${lockedRows.length})`}>
              <ul className="divide-y divide-slate-100">
                {lockedRows.map((x) => (
                  <li
                    key={x.id}
                    className="flex items-center justify-between gap-4 py-3"
                  >
                    <div>
                      <p className="font-medium text-slate-800">{x.name}</p>
                      <p className="text-xs text-slate-400">
                        {x.nis} • keluar layar {x.leave}/3
                      </p>
                    </div>
                    <button
                      className={btnCls()}
                      onClick={() => unlock(x.id, x.name)}
                    >
                      Buka akses
                    </button>
                  </li>
                ))}
              </ul>
            </Card>
          )}

          <Card>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-left text-slate-500">
                  <tr>
                    <th className="pb-2">Siswa</th>
                    <th className="pb-2">Status</th>
                    <th className="pb-2">Progres</th>
                    <th className="pb-2">Keluar App</th>
                    <th className="pb-2">Terakhir Sync</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr
                      key={r.attempt_id}
                      className="border-t border-slate-100"
                    >
                      <td className="py-2.5">
                        <p className="font-medium text-slate-800">
                          {r.student_name}
                        </p>
                        <p className="text-xs text-slate-400">{r.nis}</p>
                      </td>
                      <td>
                        <Badge
                          tone={r.status === "submitted" ? "blue" : "green"}
                        >
                          {r.status === "submitted" ? "Selesai" : "Mengerjakan"}
                        </Badge>
                      </td>
                      <td>
                        <div className="flex items-center gap-2">
                          <div className="h-2 w-24 overflow-hidden rounded-full bg-slate-200">
                            <div
                              className="h-2 bg-brand"
                              style={{
                                width: `${total ? (r.answered / total) * 100 : 0}%`,
                              }}
                            />
                          </div>
                          <span>
                            {r.answered}/{total}
                          </span>
                          {r.flagged > 0 && (
                            <span className="text-xs text-yellow-700">
                              ★{r.flagged}
                            </span>
                          )}
                        </div>
                      </td>
                      <td>
                        {r.background_count > 0 ? (
                          <Badge tone="red">{r.background_count}x</Badge>
                        ) : (
                          <span className="text-slate-400">0x</span>
                        )}
                      </td>
                      <td className="text-slate-500">
                        {r.last_sync
                          ? new Date(r.last_sync).toLocaleTimeString("id-ID")
                          : "-"}
                      </td>
                    </tr>
                  ))}
                  {rows.length === 0 && (
                    <tr>
                      <td
                        colSpan={5}
                        className="py-6 text-center text-slate-400"
                      >
                        Belum ada siswa yang memulai.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </Card>
        </>
      )}
    </>
  );
}
