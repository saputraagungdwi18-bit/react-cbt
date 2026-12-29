import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase, STATUS_LABEL } from "../lib/supabase";
import { Card, PageHeader, Badge, btnCls, inputCls } from "../components/ui";

const ALL = "__all__";

type Opt = { id: string; name: string };
type BankItem = {
  id: string;
  prompt: string;
  options: { key: string; text: string }[];
  points: number;
  answer_key: { key: string } | null;
  image_url: string | null;
};
type ExamRow = {
  id: string;
  title: string;
  status: string;
  start_at: string;
  end_at: string;
  duration_seconds: number;
  shuffle_questions: boolean;
  show_score_to_student: boolean;
  score_published: boolean;
  token_code: string | null;
  kkm: number | null;
  subject_id: string | null;
  class_id: string;
  created_by: string | null;
  classes: { name: string } | null;
  subjects: { name: string } | null;
  questions: { count: number }[];
  exam_attempts: { count: number }[];
};
type Form = {
  title: string;
  subject_id: string;
  class_id: string;
  start_at: string;
  end_at: string;
  duration_min: number;
  shuffle: boolean;
  show_score: boolean;
  token_on: boolean;
  token: string;
  kkm: string;
};
type Msg = { ok: boolean; text: string };

const EMPTY: Form = {
  title: "",
  subject_id: "",
  class_id: "",
  start_at: "",
  end_at: "",
  duration_min: 60,
  shuffle: false,
  show_score: false,
  token_on: false,
  token: "",
  kkm: "76",
};

// Token otomatis: huruf dan angka yang tidak membingungkan (tanpa 0/O, 1/I)
const genToken = () => {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = new Uint32Array(6);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (n) => chars[n % chars.length]).join("");
};

// ISO → nilai untuk input datetime-local (waktu lokal)
const toLocalInput = (iso: string) => {
  const d = new Date(iso);
  const off = d.getTimezoneOffset() * 60000;
  return new Date(d.getTime() - off).toISOString().slice(0, 16);
};
const questionsOf = (x: ExamRow) => x.questions?.[0]?.count ?? 0;
const attemptsOf = (x: ExamRow) => x.exam_attempts?.[0]?.count ?? 0;

export default function ExamsPage() {
  const [userId, setUserId] = useState("");
  const [isAdmin, setIsAdmin] = useState(false);
  const [myClassIds, setMyClassIds] = useState<string[]>([]);
  const [mySubjectIds, setMySubjectIds] = useState<string[]>([]);
  const [classes, setClasses] = useState<Opt[]>([]);
  const [subjects, setSubjects] = useState<Opt[]>([]);
  const [exams, setExams] = useState<ExamRow[]>([]);
  const [bank, setBank] = useState<BankItem[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [form, setForm] = useState<Form>(EMPTY);
  const [editId, setEditId] = useState<string | null>(null);
  const [replaceQ, setReplaceQ] = useState(false);
  const [newSubject, setNewSubject] = useState("");
  const [msg, setMsg] = useState<Msg | null>(null);
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState<ExamRow | null>(null);

  const loadBase = useCallback(async () => {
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

    const [c, s, e, tc, ts] = await Promise.all([
      supabase.from("classes").select("id,name").order("name"),
      supabase.from("subjects").select("id,name").order("name"),
      supabase
        .from("exams")
        .select(
          "*, classes(name), subjects(name), questions(count), exam_attempts(count)",
        )
        .order("start_at", { ascending: false }),
      supabase.from("teacher_classes").select("class_id"),
      supabase.from("teacher_subjects").select("subject_id"),
    ]);

    setUserId(uid);
    setIsAdmin(admin);
    setMyClassIds(
      admin ? [] : (tc.data ?? []).map((x: { class_id: string }) => x.class_id),
    );
    setMySubjectIds(
      admin
        ? []
        : (ts.data ?? []).map((x: { subject_id: string }) => x.subject_id),
    );
    setClasses(c.data ?? []);
    setSubjects(s.data ?? []);
    setExams((e.data ?? []) as unknown as ExamRow[]);
  }, []);

  useEffect(() => {
    loadBase();
  }, [loadBase]);

  // Bank soal mengikuti mapel yang dipilih
  useEffect(() => {
    setSelected([]);
    if (!form.subject_id) {
      setBank([]);
      return;
    }
    supabase
      .from("bank_questions")
      .select("id,prompt,options,points,answer_key,image_url")
      .eq("subject_id", form.subject_id)
      .order("created_at")
      .then(({ data }) => setBank((data ?? []) as unknown as BankItem[]));
  }, [form.subject_id]);

  // Kelas yang boleh dipilih: admin semua kelas, guru hanya kelas ajarnya.
  // Saat edit, kelas ujian tetap ditampilkan agar pilihannya tidak kosong.
  const selectableClasses = useMemo(() => {
    const base = isAdmin
      ? classes
      : classes.filter((c) => myClassIds.includes(c.id));
    if (editId) {
      const cur = exams.find((x) => x.id === editId);
      if (cur && !base.some((c) => c.id === cur.class_id)) {
        return [
          ...base,
          { id: cur.class_id, name: cur.classes?.name ?? "Kelas ini" },
        ];
      }
    }
    return base;
  }, [isAdmin, classes, myClassIds, editId, exams]);

  // Mapel yang boleh dipilih: admin semua mapel, guru hanya mapel ajarnya
  const selectableSubjects = useMemo(() => {
    const base = isAdmin
      ? subjects
      : subjects.filter((s) => mySubjectIds.includes(s.id));
    if (editId) {
      const cur = exams.find((x) => x.id === editId);
      if (cur?.subject_id && !base.some((s) => s.id === cur.subject_id)) {
        return [
          ...base,
          { id: cur.subject_id, name: cur.subjects?.name ?? "Mapel ini" },
        ];
      }
    }
    return base;
  }, [isAdmin, subjects, mySubjectIds, editId, exams]);

  const noTeach =
    selectableClasses.length === 0 || selectableSubjects.length === 0;
  const isOwner = (x: ExamRow) => isAdmin || x.created_by === userId;

  const editing = exams.find((x) => x.id === editId) ?? null;
  const editLocked = !!editing && attemptsOf(editing) > 0;
  const selectedPts = bank
    .filter((b) => selected.includes(b.id))
    .reduce((s, b) => s + Number(b.points), 0);

  const toggle = (id: string) =>
    setSelected((p) =>
      p.includes(id) ? p.filter((x) => x !== id) : [...p, id],
    );

  const resetForm = () => {
    setForm(EMPTY);
    setEditId(null);
    setReplaceQ(false);
    setSelected([]);
  };

  const setTokenOn = (on: boolean) =>
    setForm((f) => ({
      ...f,
      token_on: on,
      token: on ? f.token || genToken() : "",
    }));

  const addSubject = async () => {
    if (!newSubject.trim()) return;
    const { data, error } = await supabase
      .from("subjects")
      .insert({ name: newSubject.trim() })
      .select("id")
      .single();
    if (error) return setMsg({ ok: false, text: error.message });
    setNewSubject("");
    await loadBase();
    setForm((f) => ({ ...f, subject_id: data.id }));
  };

  const startEdit = (x: ExamRow) => {
    if (!isOwner(x)) {
      return setMsg({
        ok: false,
        text: "Ujian ini dibuat oleh guru lain. Anda hanya dapat melihatnya.",
      });
    }
    setMsg(null);
    setEditId(x.id);
    setReplaceQ(false);
    setSelected([]);
    setForm({
      title: x.title,
      subject_id: x.subject_id ?? "",
      class_id: x.class_id,
      start_at: toLocalInput(x.start_at),
      end_at: toLocalInput(x.end_at),
      duration_min: Math.round(x.duration_seconds / 60),
      shuffle: x.shuffle_questions,
      show_score: x.show_score_to_student,
      token_on: !!x.token_code,
      token: x.token_code ?? "",
      kkm: x.kkm == null ? "" : String(x.kkm),
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const validate = (): string | null => {
    if (noTeach) {
      return "Anda belum memiliki kelas atau mapel ajar. Minta admin mengatur di menu Pengguna.";
    }
    if (!form.title.trim()) return "Judul ujian wajib diisi.";
    if (!form.subject_id) return "Pilih mapel terlebih dahulu.";
    if (!selectableSubjects.some((s) => s.id === form.subject_id)) {
      return "Mapel ini tidak termasuk mapel ajar Anda.";
    }
    if (!form.class_id) return "Pilih kelas.";
    if (
      form.class_id !== ALL &&
      !selectableClasses.some((c) => c.id === form.class_id)
    ) {
      return "Kelas ini tidak termasuk kelas ajar Anda.";
    }
    if (!form.start_at || !form.end_at)
      return "Lengkapi waktu mulai dan selesai.";
    if (new Date(form.end_at) <= new Date(form.start_at))
      return "Waktu selesai harus setelah waktu mulai.";
    if (!form.duration_min || form.duration_min < 1)
      return "Durasi minimal 1 menit.";
    const kkm = Number(form.kkm);
    if (form.kkm === "" || !Number.isFinite(kkm) || kkm < 0 || kkm > 100) {
      return "KKM wajib diisi dengan angka 0 sampai 100.";
    }
    if (form.token_on && !form.token)
      return "Token tidak boleh kosong. Klik Acak ulang.";
    if (!editId && selected.length === 0)
      return "Pilih minimal satu soal dari bank soal mapel ini.";
    if (editId && replaceQ && selected.length === 0)
      return "Pilih minimal satu soal jika ingin mengganti soal.";
    return null;
  };

  const buildPayload = (classId: string) => ({
    title: form.title.trim(),
    subject_id: form.subject_id,
    class_id: classId,
    start_at: new Date(form.start_at).toISOString(),
    end_at: new Date(form.end_at).toISOString(),
    duration_seconds: Number(form.duration_min) * 60,
    shuffle_questions: form.shuffle,
    show_score_to_student: form.show_score,
    token_code: form.token_on && form.token ? form.token : null,
    kkm: Number(form.kkm),
  });

  // Salin soal terpilih dari bank ke ujian (sebagai salinan, bukan referensi)
  const copyQuestions = async (examId: string, picked: BankItem[]) => {
    const { data: qs, error: qe } = await supabase
      .from("questions")
      .insert(
        picked.map((b, i) => ({
          exam_id: examId,
          type: "mcq",
          prompt: b.prompt,
          image_url: b.image_url,
          options: b.options,
          points: b.points,
          position: i,
        })),
      )
      .select("id,position");
    if (qe) throw new Error("Gagal menyalin soal: " + qe.message);

    const { error: ke } = await supabase.from("question_answers").insert(
      (qs ?? []).map((q: { id: string; position: number }) => ({
        question_id: q.id,
        answer_key: picked[q.position].answer_key,
      })),
    );
    if (ke) throw new Error("Gagal menyalin kunci jawaban: " + ke.message);
  };

  const save = async () => {
    const v = validate();
    if (v) return setMsg({ ok: false, text: v });
    if (editId && replaceQ && editLocked) {
      return setMsg({
        ok: false,
        text: "Soal tidak bisa diganti karena ujian ini sudah dikerjakan siswa.",
      });
    }

    const picked = bank.filter((b) => selected.includes(b.id));
    setBusy(true);
    setMsg(null);
    try {
      if (editId) {
        const { error } = await supabase
          .from("exams")
          .update(buildPayload(form.class_id))
          .eq("id", editId);
        if (error) throw error;

        if (replaceQ) {
          const { error: de } = await supabase
            .from("questions")
            .delete()
            .eq("exam_id", editId);
          if (de) throw de;
          await copyQuestions(editId, picked);
          setMsg({
            ok: true,
            text: `Ujian "${form.title.trim()}" diperbarui dengan ${picked.length} soal baru.`,
          });
        } else {
          setMsg({
            ok: true,
            text: `Ujian "${form.title.trim()}" diperbarui.`,
          });
        }
      } else {
        // "Semua kelas": satu jadwal untuk setiap kelas yang boleh dipilih
        const targets =
          form.class_id === ALL
            ? selectableClasses.map((c) => c.id)
            : [form.class_id];
        if (targets.length === 0)
          throw new Error("Belum ada kelas yang bisa dipilih.");

        const created: string[] = [];
        try {
          for (const cid of targets) {
            const { data: exam, error } = await supabase
              .from("exams")
              .insert({
                ...buildPayload(cid),
                created_by: userId,
                status: "draft",
              })
              .select("id")
              .single();
            if (error) throw error;
            created.push(exam.id);
            await copyQuestions(exam.id, picked);
          }
        } catch (e) {
          // Batalkan semua jadwal yang setengah jadi
          if (created.length)
            await supabase.from("exams").delete().in("id", created);
          throw e;
        }

        setMsg({
          ok: true,
          text:
            targets.length > 1
              ? `${targets.length} jadwal dibuat (satu per kelas) dengan ${picked.length} soal. Klik Terbitkan pada tiap jadwal.`
              : `Jadwal "${form.title.trim()}" dibuat dengan ${picked.length} soal. Klik Terbitkan agar siswa bisa melihatnya.`,
        });
      }
      resetForm();
      loadBase();
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    }
    setBusy(false);
  };

  const publish = async (x: ExamRow) => {
    if (!isOwner(x)) return;
    if (questionsOf(x) === 0)
      return setMsg({ ok: false, text: "Ujian ini belum punya soal." });
    const { error } = await supabase
      .from("exams")
      .update({ status: "published" })
      .eq("id", x.id);
    if (error) return setMsg({ ok: false, text: error.message });
    setMsg({ ok: true, text: `Ujian "${x.title}" diterbitkan.` });
    loadBase();
  };

  const confirmDelete = async () => {
    if (!deleting) return;
    setBusy(true);
    const { error } = await supabase
      .from("exams")
      .delete()
      .eq("id", deleting.id);
    setBusy(false);
    const title = deleting.title;
    setDeleting(null);
    if (error)
      return setMsg({ ok: false, text: "Gagal menghapus: " + error.message });
    if (editId === deleting.id) resetForm();
    setMsg({ ok: true, text: `Ujian "${title}" telah dihapus.` });
    loadBase();
  };

  const canReplace = !editing || !editLocked;
  const showBank = !editing || replaceQ;

  return (
    <>
      <PageHeader
        title="Jadwal Ujian"
        subtitle={
          isAdmin
            ? "Pilih mapel, pilih soal dari bank soal, lalu jadwalkan ujian"
            : "Jadwalkan ujian untuk mapel dan kelas ajar Anda. Ujian guru lain hanya dapat dilihat."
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

      <div className="grid gap-6 xl:grid-cols-5">
        {/* ===== Form buat / edit ===== */}
        <Card
          title={editing ? `Edit: ${editing.title}` : "Buat Jadwal Ujian"}
          className="xl:col-span-2"
          action={
            editing && (
              <button
                className={btnCls("ghost")}
                onClick={() => {
                  resetForm();
                  setMsg(null);
                }}
              >
                Batal Edit
              </button>
            )
          }
        >
          <div className="space-y-3">
            {noTeach && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                Anda belum memiliki kelas atau mapel ajar. Minta admin mengatur
                di menu Pengguna.
              </div>
            )}

            <input
              className={inputCls}
              placeholder="Judul ujian"
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
            />

            <select
              className={inputCls}
              value={form.subject_id}
              onChange={(e) => setForm({ ...form, subject_id: e.target.value })}
              disabled={noTeach}
            >
              <option value="">Pilih mapel…</option>
              {selectableSubjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
            {isAdmin && (
              <div className="flex gap-2">
                <input
                  className={inputCls}
                  placeholder="Mapel baru"
                  value={newSubject}
                  onChange={(e) => setNewSubject(e.target.value)}
                />
                <button className={btnCls("ghost")} onClick={addSubject}>
                  + Mapel
                </button>
              </div>
            )}

            <select
              className={inputCls}
              value={form.class_id}
              onChange={(e) => setForm({ ...form, class_id: e.target.value })}
              disabled={noTeach}
            >
              <option value="">Pilih kelas…</option>
              {!editId && selectableClasses.length > 0 && (
                <option value={ALL}>
                  {isAdmin ? "Semua kelas" : "Semua kelas ajar"} (
                  {selectableClasses.length} kelas)
                </option>
              )}
              {selectableClasses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            {form.class_id === ALL && (
              <p className="text-xs text-slate-500">
                Jadwal dibuat terpisah untuk setiap kelas, dengan soal dan waktu
                yang sama.
              </p>
            )}

            <div className="grid grid-cols-2 gap-3">
              <label className="text-xs font-semibold text-slate-500">
                Mulai
                <input
                  type="datetime-local"
                  className={inputCls}
                  value={form.start_at}
                  onChange={(e) =>
                    setForm({ ...form, start_at: e.target.value })
                  }
                />
              </label>
              <label className="text-xs font-semibold text-slate-500">
                Selesai
                <input
                  type="datetime-local"
                  className={inputCls}
                  value={form.end_at}
                  onChange={(e) => setForm({ ...form, end_at: e.target.value })}
                />
              </label>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <label className="text-xs font-semibold text-slate-500">
                Durasi (menit)
                <input
                  type="number"
                  min={1}
                  className={inputCls}
                  value={form.duration_min}
                  onChange={(e) =>
                    setForm({ ...form, duration_min: Number(e.target.value) })
                  }
                />
              </label>
              <label className="text-xs font-semibold text-slate-500">
                KKM (0–100)
                <input
                  type="number"
                  min={0}
                  max={100}
                  step={1}
                  inputMode="numeric"
                  className={inputCls}
                  value={form.kkm}
                  onChange={(e) =>
                    setForm({ ...form, kkm: e.target.value.replace(/\D/g, "") })
                  }
                />
              </label>
            </div>

            {/* Token: opsional, dibuat otomatis */}
            <div className="rounded-xl border border-slate-200 p-3">
              <label className="flex items-center gap-2 text-sm font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={form.token_on}
                  onChange={(e) => setTokenOn(e.target.checked)}
                />
                Gunakan token ujian
              </label>
              {form.token_on && (
                <div className="mt-2 flex gap-2">
                  <input
                    readOnly
                    className={inputCls + " font-mono tracking-widest"}
                    value={form.token}
                  />
                  <button
                    type="button"
                    className={btnCls("ghost")}
                    onClick={() =>
                      setForm((f) => ({ ...f, token: genToken() }))
                    }
                  >
                    Acak ulang
                  </button>
                </div>
              )}
              <p className="mt-1 text-xs text-slate-500">
                {form.token_on
                  ? "Siswa wajib memasukkan token ini sebelum memulai."
                  : "Tanpa token, siswa bisa langsung memulai saat ujian berlangsung."}
              </p>
            </div>

            <div className="flex flex-wrap gap-6 text-sm">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={form.shuffle}
                  onChange={(e) =>
                    setForm({ ...form, shuffle: e.target.checked })
                  }
                />
                Acak soal
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={form.show_score}
                  onChange={(e) =>
                    setForm({ ...form, show_score: e.target.checked })
                  }
                />
                Izinkan siswa melihat nilai
              </label>
            </div>

            {editing && (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                <label className="flex items-center gap-2 text-sm font-medium text-slate-700">
                  <input
                    type="checkbox"
                    disabled={!canReplace}
                    checked={replaceQ}
                    onChange={(e) => {
                      setReplaceQ(e.target.checked);
                      setSelected([]);
                    }}
                  />
                  Ganti soal dari bank
                </label>
                <p className="mt-1 text-xs text-slate-500">
                  {editLocked
                    ? "Ujian ini sudah dikerjakan siswa, sehingga soal tidak bisa diganti."
                    : `Soal saat ini: ${questionsOf(editing)} soal. Biarkan kosong untuk tetap memakai soal lama.`}
                </p>
              </div>
            )}

            <button
              className={btnCls() + " w-full"}
              onClick={save}
              disabled={busy || noTeach}
            >
              {busy
                ? "Menyimpan…"
                : editing
                  ? "Simpan Perubahan"
                  : "Simpan Jadwal"}
            </button>
          </div>
        </Card>

        <div className="space-y-6 xl:col-span-3">
          {/* ===== Pilih soal dari bank ===== */}
          <Card title="Pilih Soal dari Bank">
            {!showBank && (
              <p className="text-sm text-slate-500">
                Soal ujian ini tidak diubah ({questionsOf(editing!)} soal).
                Centang &quot;Ganti soal dari bank&quot; di form untuk memilih
                soal baru.
              </p>
            )}
            {showBank && (
              <>
                {!form.subject_id && (
                  <p className="text-sm text-slate-400">
                    Pilih mapel terlebih dahulu.
                  </p>
                )}
                {form.subject_id && bank.length === 0 && (
                  <p className="text-sm text-slate-400">
                    Bank soal mapel ini masih kosong. Tambahkan di menu Bank
                    Soal.
                  </p>
                )}
                {form.subject_id && bank.length > 0 && (
                  <>
                    <div className="mb-3 flex items-center justify-between text-sm">
                      <span>
                        {selected.length} dari {bank.length} soal dipilih •{" "}
                        {selectedPts} poin
                      </span>
                      <button
                        className={btnCls("ghost")}
                        onClick={() => setSelected(bank.map((b) => b.id))}
                      >
                        Pilih semua
                      </button>
                    </div>
                    <ol className="max-h-96 space-y-2 overflow-y-auto pr-1">
                      {bank.map((b, i) => (
                        <li key={b.id}>
                          <label className="tap flex cursor-pointer gap-3 rounded-lg border border-slate-200 p-3 hover:bg-slate-50">
                            <input
                              type="checkbox"
                              className="mt-1"
                              checked={selected.includes(b.id)}
                              onChange={() => toggle(b.id)}
                            />
                            <div className="flex-1 text-sm">
                              <p className="font-medium">
                                {i + 1}. {b.prompt}
                              </p>
                              <p className="text-xs text-slate-500">
                                Kunci {b.answer_key?.key} • {Number(b.points)}{" "}
                                poin
                              </p>
                            </div>
                          </label>
                        </li>
                      ))}
                    </ol>
                  </>
                )}
              </>
            )}
          </Card>

          {/* ===== Daftar ujian ===== */}
          <Card title={`Daftar Ujian (${exams.length})`}>
            <div className="space-y-3">
              {exams.map((x) => {
                const owner = isOwner(x);
                return (
                  <div
                    key={x.id}
                    className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4 transition ${
                      editId === x.id
                        ? "border-brand bg-brand/5"
                        : "border-slate-200 hover:bg-slate-50/60"
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="truncate font-semibold">
                        {x.title}
                        {!owner && (
                          <span className="ml-2 text-xs font-normal text-slate-400">
                            • dibuat guru lain
                          </span>
                        )}
                      </p>
                      <p className="text-xs text-slate-500">
                        {x.subjects?.name ?? "-"} • {x.classes?.name} •{" "}
                        {new Date(x.start_at).toLocaleString("id-ID")} •{" "}
                        {x.duration_seconds / 60} mnt • {questionsOf(x)} soal •{" "}
                        {attemptsOf(x)} peserta
                      </p>
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        <Badge tone="slate">KKM {x.kkm ?? "-"}</Badge>
                        {x.token_code ? (
                          <Badge tone="blue">Token {x.token_code}</Badge>
                        ) : (
                          <Badge tone="slate">Tanpa token</Badge>
                        )}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge
                        tone={
                          x.status === "published"
                            ? "green"
                            : x.status === "closed"
                              ? "red"
                              : "slate"
                        }
                      >
                        {STATUS_LABEL[x.status]}
                      </Badge>
                      {x.score_published && (
                        <Badge tone="blue">Nilai terbit</Badge>
                      )}
                      {owner && x.status === "draft" && (
                        <button className={btnCls()} onClick={() => publish(x)}>
                          Terbitkan
                        </button>
                      )}
                      {owner && (
                        <>
                          <button
                            onClick={() => startEdit(x)}
                            className="tap rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-semibold text-slate-600 hover:bg-slate-50"
                          >
                            Edit
                          </button>
                          <button
                            onClick={() => setDeleting(x)}
                            className="tap rounded-lg border border-red-200 px-3 py-1.5 text-sm font-semibold text-red-600 hover:bg-red-50"
                          >
                            Hapus
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
              {exams.length === 0 && (
                <p className="text-sm text-slate-400">Belum ada jadwal.</p>
              )}
            </div>
            <p className="mt-4 text-xs text-slate-400">
              Untuk menutup ujian yang sedang berjalan, gunakan Akhiri Sesi di
              menu Live Monitor.
            </p>
          </Card>
        </div>
      </div>

      {/* ===== Modal Hapus ===== */}
      {deleting && (
        <div
          className="anim-fade-in fixed inset-0 z-50 grid place-items-center bg-slate-900/50 p-4 backdrop-blur-sm"
          onClick={() => !busy && setDeleting(null)}
        >
          <div
            className="anim-fade-up w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="text-lg font-bold text-slate-900">
              Hapus jadwal ujian?
            </h2>
            <p className="mt-2 text-sm text-slate-600">
              Ujian <span className="font-semibold">{deleting.title}</span> akan
              dihapus permanen.
            </p>
            <div className="mt-3 space-y-2 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">
              <p>
                • {questionsOf(deleting)} soal dan kunci jawabannya ikut
                terhapus.
              </p>
              {attemptsOf(deleting) > 0 && (
                <p>
                  • {attemptsOf(deleting)} peserta yang sudah mengerjakan
                  beserta jawaban dan nilainya ikut terhapus.
                </p>
              )}
              <p className="font-semibold">
                Tindakan ini tidak bisa dibatalkan.
              </p>
            </div>
            <div className="mt-6 flex justify-end gap-2">
              <button
                className={btnCls("ghost")}
                onClick={() => setDeleting(null)}
                disabled={busy}
              >
                Batal
              </button>
              <button
                className={btnCls("danger")}
                onClick={confirmDelete}
                disabled={busy}
              >
                {busy ? "Menghapus…" : "Ya, Hapus"}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
