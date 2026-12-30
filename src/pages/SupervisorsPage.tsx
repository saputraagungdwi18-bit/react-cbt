import { useCallback, useEffect, useState } from "react";
import { Card, PageHeader, btnCls, inputCls } from "../components/ui";
import { supabase } from "../lib/supabase";

type ExamOpt = {
  id: string;
  title: string;
  class_id: string;
  start_at: string;
  end_at: string;
  classes: { name: string } | null;
  subjects: { name: string } | null;
};
type RoomOpt = { id: string; name: string };
type TeacherOpt = { id: string; full_name: string };
type Msg = { ok: boolean; text: string };

const fmt = (iso: string) =>
  new Date(iso).toLocaleString("id-ID", {
    dateStyle: "medium",
    timeStyle: "short",
  });

export default function SupervisorsPage() {
  const [exams, setExams] = useState<ExamOpt[]>([]);
  const [teachers, setTeachers] = useState<TeacherOpt[]>([]);
  const [examId, setExamId] = useState("");
  const [rooms, setRooms] = useState<RoomOpt[]>([]);
  const [assign, setAssign] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<Msg | null>(null);

  useEffect(() => {
    (async () => {
      const [e, t] = await Promise.all([
        supabase
          .from("exams")
          .select(
            "id,title,class_id,start_at,end_at,classes(name),subjects(name)",
          )
          .order("start_at", { ascending: false }),
        supabase
          .from("profiles")
          .select("id,full_name")
          .eq("role", "teacher")
          .order("full_name"),
      ]);
      setExams((e.data ?? []) as unknown as ExamOpt[]);
      setTeachers((t.data ?? []) as TeacherOpt[]);
    })();
  }, []);

  // Ruang diambil dari siswa kelas ujian ini, lalu pengawas saat ini ikut dimuat
  const loadExam = useCallback(
    async (id: string) => {
      setExamId(id);
      setMsg(null);
      setAssign({});
      setRooms([]);
      const exam = exams.find((x) => x.id === id);
      if (!exam) return;

      const { data: st } = await supabase
        .from("profiles")
        .select("room_id")
        .eq("role", "student")
        .eq("class_id", exam.class_id)
        .not("room_id", "is", null);
      const ids = [...new Set((st ?? []).map((r: any) => r.room_id as string))];

      const { data: rm } = ids.length
        ? await supabase
            .from("rooms")
            .select("id,name")
            .in("id", ids)
            .order("name")
        : { data: [] as RoomOpt[] };
      const { data: sv } = await supabase
        .from("exam_supervisors")
        .select("room_id,teacher_id")
        .eq("exam_id", id);

      setRooms((rm ?? []) as RoomOpt[]);
      setAssign(
        Object.fromEntries(
          (sv ?? []).map((r: any) => [
            r.room_id as string,
            r.teacher_id as string,
          ]),
        ),
      );
    },
    [exams],
  );

  const save = async () => {
    if (!examId) return;
    setBusy(true);
    setMsg(null);
    const { error: de } = await supabase
      .from("exam_supervisors")
      .delete()
      .eq("exam_id", examId);
    if (de) {
      setBusy(false);
      return setMsg({ ok: false, text: de.message });
    }
    const rows = Object.entries(assign)
      .filter(([, teacher]) => !!teacher)
      .map(([room_id, teacher_id]) => ({
        exam_id: examId,
        room_id,
        teacher_id,
      }));
    if (rows.length) {
      const { error: ie } = await supabase
        .from("exam_supervisors")
        .insert(rows);
      if (ie) {
        setBusy(false);
        return setMsg({ ok: false, text: ie.message });
      }
    }
    setBusy(false);
    setMsg({
      ok: true,
      text: `Pengawas tersimpan untuk ${rows.length} ruang.`,
    });
  };

  const selected = exams.find((x) => x.id === examId);

  return (
    <>
      <PageHeader
        title="Pengawas Ujian"
        subtitle="Tetapkan pengawas untuk setiap ruang pada ujian."
      />

      {msg && (
        <div
          className={`mb-6 rounded-lg border px-4 py-3 text-sm ${
            msg.ok
              ? "border-green-200 bg-green-50 text-green-800"
              : "border-red-200 bg-red-50 text-red-700"
          }`}
        >
          {msg.text}
        </div>
      )}

      <Card title="Pilih ujian">
        <select
          className={inputCls}
          value={examId}
          onChange={(e) => loadExam(e.target.value)}
        >
          <option value="">— Pilih ujian —</option>
          {exams.map((x) => (
            <option key={x.id} value={x.id}>
              {x.title} • {x.classes?.name ?? "-"} • {fmt(x.start_at)}
            </option>
          ))}
        </select>
        {selected && (
          <p className="mt-2 text-sm text-slate-500">
            Mapel: {selected.subjects?.name ?? "-"} • {fmt(selected.start_at)} –{" "}
            {fmt(selected.end_at)}
          </p>
        )}
      </Card>

      {examId && (
        <div className="mt-6">
          <Card title="Pengawas per ruang">
            {rooms.length === 0 ? (
              <p className="py-6 text-center text-sm text-slate-400">
                Belum ada siswa di kelas ini yang punya ruang. Atur ruang siswa
                di menu Pengguna.
              </p>
            ) : (
              <div className="space-y-4">
                {rooms.map((r) => (
                  <div
                    key={r.id}
                    className="grid items-center gap-3 sm:grid-cols-2"
                  >
                    <p className="font-semibold text-slate-800">{r.name}</p>
                    <select
                      className={inputCls}
                      value={assign[r.id] ?? ""}
                      onChange={(e) =>
                        setAssign((m) => ({ ...m, [r.id]: e.target.value }))
                      }
                    >
                      <option value="">— Belum ditetapkan —</option>
                      {teachers.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.full_name}
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
                <div className="flex justify-end pt-2">
                  <button className={btnCls()} onClick={save} disabled={busy}>
                    {busy ? "Menyimpan…" : "Simpan Pengawas"}
                  </button>
                </div>
              </div>
            )}
          </Card>
        </div>
      )}
    </>
  );
}
