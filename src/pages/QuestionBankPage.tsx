import { useCallback, useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import * as XLSX from "xlsx";
import { supabase } from "../lib/supabase";
import { Card, PageHeader, Badge, btnCls, inputCls } from "../components/ui";
import {
  parseQuestionText,
  readWordFile,
  downloadWordTemplate,
  downloadTxtTemplate,
  downloadExcelTemplate,
  type ParsedQ,
} from "../lib/questionDocs";

type Subject = { id: string; name: string };
type Item = {
  id: string;
  prompt: string;
  options: { key: string; text: string }[];
  points: number;
  answer_key: { key: string } | null;
  image_url: string | null;
};
type Form = {
  prompt: string;
  A: string;
  B: string;
  C: string;
  D: string;
  E: string;
  key: string;
  points: string;
};
type Msg = { ok: boolean; text: string };
type Totals = Record<string, { count: number; points: number }>;
type ItemData = {
  prompt: string;
  options: { key: string; text: string }[];
  key: string;
  points: number;
};

const EMPTY: Form = {
  prompt: "",
  A: "",
  B: "",
  C: "",
  D: "",
  E: "",
  key: "A",
  points: "1",
};
const LETTERS = ["A", "B", "C", "D", "E"] as const;
const BLOCKED_KEYS = [".", ",", "e", "E", "+", "-"];

const parsePoints = (v: string): number | null =>
  /^\d+$/.test(v) && Number(v) >= 1 ? Number(v) : null;

// Daftar langkah pengisian untuk panel impor (teks disimpan sebagai data agar JSX tetap sederhana)
const FORMAT_STEPS: string[] = [
  "Setiap soal diawali nomor, contoh: 1. Teks soal",
  "Opsi memakai huruf, contoh: A. Pilihan sampai E.",
  "Baris Kunci: B wajib. Baris Poin: 2 boleh dihapus (default 1)",
  "Pisahkan setiap soal dengan satu baris kosong",
  "Google Docs: File, Download, Microsoft Word (.docx) atau Plain text (.txt)",
];

// Kerangka modal yang dirender ke body agar tidak terpotong
function Modal({
  onClose,
  children,
}: {
  onClose: () => void;
  children: ReactNode;
}) {
  return createPortal(
    <div
      className="anim-fade-in fixed inset-0 z-[100] flex overflow-y-auto bg-slate-900/50 p-4 py-8 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="anim-fade-up m-auto w-full max-w-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {children}
      </div>
    </div>,
    document.body,
  );
}

export default function QuestionBankPage() {
  const [isAdmin, setIsAdmin] = useState(false);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [totals, setTotals] = useState<Totals>({});
  const [subjectId, setSubjectId] = useState("");
  const [newSubject, setNewSubject] = useState("");
  const [items, setItems] = useState<Item[]>([]);
  const [form, setForm] = useState<Form>(EMPTY);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [image, setImage] = useState<File | null>(null);
  // Poin soal terakhir yang disimpan, dipakai sebagai nilai awal soal berikutnya
  const [lastPoints, setLastPoints] = useState("1");
  const [msg, setMsg] = useState<Msg | null>(null);
  const [busy, setBusy] = useState(false);

  // Impor dari Word / Google Docs
  const [docOpen, setDocOpen] = useState(false);
  const [docItems, setDocItems] = useState<ParsedQ[]>([]);
  const [docName, setDocName] = useState("");
  const [docBusy, setDocBusy] = useState(false);
  const [docErr, setDocErr] = useState("");

  const loadTotals = useCallback(async () => {
    const { data } = await supabase
      .from("bank_questions")
      .select("subject_id,points");
    const t: Totals = {};
    (data ?? []).forEach((x: { subject_id: string; points: number }) => {
      const cur = t[x.subject_id] ?? { count: 0, points: 0 };
      t[x.subject_id] = {
        count: cur.count + 1,
        points: cur.points + Number(x.points),
      };
    });
    setTotals(t);
  }, []);

  // Admin melihat semua mapel. Guru hanya melihat mapel ajarnya.
  const loadSubjects = useCallback(async () => {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    const { data: prof } = await supabase
      .from("profiles")
      .select("role")
      .eq("id", user?.id ?? "")
      .maybeSingle();
    const admin = prof?.role === "admin";

    const { data: all } = await supabase
      .from("subjects")
      .select("id,name")
      .order("name");
    let allowed: Subject[] = all ?? [];

    if (!admin) {
      const { data: ts } = await supabase
        .from("teacher_subjects")
        .select("subject_id");
      const ids = (ts ?? []).map((x: { subject_id: string }) => x.subject_id);
      allowed = allowed.filter((s) => ids.includes(s.id));
    }

    setIsAdmin(admin);
    setSubjects(allowed);
    setSubjectId((prev) =>
      prev && allowed.some((s) => s.id === prev)
        ? prev
        : (allowed[0]?.id ?? ""),
    );
  }, []);

  const loadItems = useCallback(async (id: string) => {
    if (!id) return setItems([]);
    const { data } = await supabase
      .from("bank_questions")
      .select("id,prompt,options,points,answer_key,image_url")
      .eq("subject_id", id)
      .order("created_at");
    setItems((data ?? []) as unknown as Item[]);
  }, []);

  useEffect(() => {
    loadSubjects();
    loadTotals();
  }, [loadSubjects, loadTotals]);

  useEffect(() => {
    loadItems(subjectId);
  }, [subjectId, loadItems]);

  const resetForm = (pts: string = lastPoints) => {
    setForm({ ...EMPTY, points: pts });
    setEditingId(null);
    setImage(null);
  };

  const changeSubject = (id: string) => {
    setSubjectId(id);
    resetForm();
  };

  // Hanya admin yang dapat membuat mapel baru. Mapel guru diatur di menu Pengguna.
  const addSubject = async () => {
    if (!isAdmin)
      return setMsg({
        ok: false,
        text: "Mapel baru hanya dapat dibuat oleh admin.",
      });
    if (!newSubject.trim()) return;
    const { data, error } = await supabase
      .from("subjects")
      .insert({ name: newSubject.trim() })
      .select("id")
      .single();
    if (error) return setMsg({ ok: false, text: error.message });
    setNewSubject("");
    await loadSubjects();
    changeSubject(data.id);
  };

  const startEdit = (q: Item) => {
    const map: Record<string, string> = {};
    q.options.forEach((o) => (map[o.key] = o.text));
    setEditingId(q.id);
    setForm({
      prompt: q.prompt,
      A: map.A ?? "",
      B: map.B ?? "",
      C: map.C ?? "",
      D: map.D ?? "",
      E: map.E ?? "",
      key: q.answer_key?.key ?? "A",
      points: String(Number(q.points)),
    });
    setImage(null);
    setMsg(null);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const uploadImage = async (id: string, file: File) => {
    const path = `bank/${subjectId}/${id}-${file.name.replace(/\s+/g, "_")}`;
    const { error: ue } = await supabase.storage
      .from("question-images")
      .upload(path, file, { upsert: true });
    if (ue) throw ue;
    const { error: ie } = await supabase
      .from("bank_questions")
      .update({ image_url: path })
      .eq("id", id);
    if (ie) throw ie;
  };

  const insertItem = async (d: ItemData, file: File | null) => {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    const { data: row, error } = await supabase
      .from("bank_questions")
      .insert({
        subject_id: subjectId,
        created_by: user!.id,
        type: "mcq",
        prompt: d.prompt,
        options: d.options,
        answer_key: { key: d.key },
        points: d.points,
      })
      .select("id")
      .single();
    if (error) throw error;
    if (file) await uploadImage(row.id, file);
  };

  const updateItem = async (id: string, d: ItemData, file: File | null) => {
    const { error } = await supabase
      .from("bank_questions")
      .update({
        prompt: d.prompt,
        options: d.options,
        answer_key: { key: d.key },
        points: d.points,
      })
      .eq("id", id);
    if (error) throw error;
    if (file) await uploadImage(id, file);
  };

  const save = async () => {
    if (!subjectId) return setMsg({ ok: false, text: "Pilih mapel dulu." });
    if (!form.prompt.trim())
      return setMsg({ ok: false, text: "Teks soal wajib diisi." });
    const opts = LETTERS.filter((k) => form[k].trim()).map((k) => ({
      key: k,
      text: form[k].trim(),
    }));
    if (opts.length < 2)
      return setMsg({ ok: false, text: "Isi minimal dua opsi jawaban." });
    if (!opts.some((o) => o.key === form.key)) {
      return setMsg({
        ok: false,
        text: "Kunci jawaban harus salah satu opsi yang diisi.",
      });
    }
    const pts = parsePoints(form.points);
    if (pts === null)
      return setMsg({
        ok: false,
        text: "Poin harus bilangan bulat, minimal 1.",
      });

    const data: ItemData = {
      prompt: form.prompt.trim(),
      options: opts,
      key: form.key,
      points: pts,
    };

    setBusy(true);
    setMsg(null);
    try {
      if (editingId) {
        await updateItem(editingId, data, image);
        setMsg({ ok: true, text: "Soal diperbarui." });
      } else {
        await insertItem(data, image);
        setMsg({ ok: true, text: "Soal tersimpan." });
      }
      setLastPoints(String(data.points));
      resetForm(String(data.points));
      loadItems(subjectId);
      loadTotals();
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    }
    setBusy(false);
  };

  // Format Excel: prompt | A | B | C | D | E | kunci | poin
  const importXlsx = async (file: File) => {
    if (!subjectId) return setMsg({ ok: false, text: "Pilih mapel dulu." });
    setBusy(true);
    const wb = XLSX.read(await file.arrayBuffer());
    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(
      wb.Sheets[wb.SheetNames[0]],
    );
    let n = 0;
    try {
      for (const r of rows) {
        const opts = LETTERS.filter((k) => r[k]).map((k) => ({
          key: k,
          text: String(r[k]),
        }));
        const pts = Math.max(
          1,
          parseInt(String(r.poin ?? 1).replace(/\D/g, ""), 10) || 1,
        );
        await insertItem(
          {
            prompt: String(r.prompt),
            options: opts,
            key: String(r.kunci).toUpperCase(),
            points: pts,
          },
          null,
        );
        n++;
      }
      setMsg({ ok: true, text: `Berhasil import ${n} soal.` });
    } catch (e) {
      setMsg({
        ok: false,
        text: `Berhenti di baris ${n + 1}: ${(e as Error).message}`,
      });
    }
    setBusy(false);
    loadItems(subjectId);
    loadTotals();
  };

  // ===== Impor Word / Google Docs =====
  const openDoc = () => {
    setDocItems([]);
    setDocName("");
    setDocErr("");
    setDocOpen(true);
  };

  const readDoc = async (file: File) => {
    setDocErr("");
    setDocItems([]);
    setDocName(file.name);
    setDocBusy(true);
    try {
      const name = file.name.toLowerCase();
      let text = "";
      if (name.endsWith(".docx")) text = await readWordFile(file);
      else if (name.endsWith(".txt")) text = await file.text();
      else
        throw new Error(
          "Format belum didukung. Gunakan .docx (Word / Google Docs) atau .txt. Format .doc lama harus disimpan ulang sebagai .docx.",
        );

      const items = parseQuestionText(text);
      if (items.length === 0) {
        throw new Error(
          'Tidak ditemukan soal. Pastikan setiap soal diawali nomor, contoh "1. Teks soal".',
        );
      }
      setDocItems(items);
    } catch (e) {
      setDocErr((e as Error).message);
    }
    setDocBusy(false);
  };

  const validDocs = docItems.filter((d) => d.errors.length === 0);

  const saveDoc = async () => {
    if (!subjectId) return setDocErr("Pilih mapel dulu.");
    if (validDocs.length === 0)
      return setDocErr("Tidak ada soal valid untuk disimpan.");
    setDocBusy(true);
    setDocErr("");
    let n = 0;
    try {
      for (const d of validDocs) {
        await insertItem(
          {
            prompt: d.prompt,
            options: d.options,
            key: d.key,
            points: d.points,
          },
          null,
        );
        n++;
      }
      setMsg({ ok: true, text: `${n} soal dari ${docName} berhasil diimpor.` });
      setDocOpen(false);
      setDocItems([]);
      setDocName("");
    } catch (e) {
      setDocErr(`Berhenti setelah ${n} soal: ${(e as Error).message}`);
    }
    setDocBusy(false);
    loadItems(subjectId);
    loadTotals();
  };

  const remove = async (id: string) => {
    if (
      !confirm(
        "Hapus soal ini dari bank? Soal yang sudah disalin ke ujian tidak ikut terhapus.",
      )
    )
      return;
    const { error } = await supabase
      .from("bank_questions")
      .delete()
      .eq("id", id);
    if (error) return setMsg({ ok: false, text: error.message });
    if (editingId === id) resetForm();
    loadItems(subjectId);
    loadTotals();
  };

  const totalPts = items.reduce((sum, q) => sum + Number(q.points), 0);
  const subjectName = subjects.find((s) => s.id === subjectId)?.name ?? "-";
  const noSubject = !isAdmin && subjects.length === 0;

  return (
    <>
      <PageHeader
        title="Bank Soal"
        subtitle="Soal disimpan per mapel. Saat menjadwalkan ujian, pilih soal dari sini."
        actions={
          <div className="flex flex-wrap gap-2">
            <select
              className={inputCls + " w-72"}
              value={subjectId}
              onChange={(e) => changeSubject(e.target.value)}
              disabled={subjects.length === 0}
            >
              {subjects.length === 0 && (
                <option value="">Belum ada mapel</option>
              )}
              {subjects.length > 0 && <option value="">— Pilih mapel —</option>}
              {subjects.map((s) => {
                const t = totals[s.id];
                return (
                  <option key={s.id} value={s.id}>
                    {s.name} — {t?.count ?? 0} soal • {t?.points ?? 0} poin
                  </option>
                );
              })}
            </select>
            {isAdmin && (
              <>
                <input
                  className={inputCls + " w-44"}
                  placeholder="Mapel baru"
                  value={newSubject}
                  onChange={(e) => setNewSubject(e.target.value)}
                />
                <button className={btnCls("ghost")} onClick={addSubject}>
                  + Mapel
                </button>
              </>
            )}
          </div>
        }
      />

      {noSubject && (
        <div className="mb-6 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          Anda belum memiliki mapel ajar. Minta admin mengatur mapel ajar Anda
          di menu Pengguna.
        </div>
      )}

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

      <div className="space-y-6">
        <Card
          title={editingId ? "Edit Soal" : "Tambah Soal (Pilihan Ganda)"}
          action={
            editingId && (
              <button className={btnCls("ghost")} onClick={() => resetForm()}>
                Batal Edit
              </button>
            )
          }
        >
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="lg:col-span-2">
              <label className="mb-1 block text-xs font-semibold text-slate-500">
                Teks soal
              </label>
              <textarea
                className={inputCls + " min-h-[110px] w-full"}
                rows={4}
                placeholder="Tulis pertanyaan di sini"
                value={form.prompt}
                onChange={(e) => setForm({ ...form, prompt: e.target.value })}
              />
            </div>

            {LETTERS.map((k) => (
              <div key={k}>
                <label className="mb-1 block text-xs font-semibold text-slate-500">
                  Opsi {k}
                  {k === "E" ? " (opsional)" : ""}
                </label>
                <input
                  className={inputCls}
                  placeholder={`Opsi ${k}`}
                  value={form[k]}
                  onChange={(e) => setForm({ ...form, [k]: e.target.value })}
                />
              </div>
            ))}

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-500">
                Kunci jawaban
              </label>
              <select
                className={inputCls}
                value={form.key}
                onChange={(e) => setForm({ ...form, key: e.target.value })}
              >
                {LETTERS.map((k) => (
                  <option key={k}>{k}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-500">
                Poin (bilangan bulat)
              </label>
              <input
                type="number"
                min={1}
                step={1}
                inputMode="numeric"
                className={inputCls}
                value={form.points}
                onKeyDown={(e) => {
                  if (BLOCKED_KEYS.includes(e.key)) e.preventDefault();
                }}
                onChange={(e) => setForm({ ...form, points: e.target.value })}
                onBlur={() =>
                  setForm((f) => ({
                    ...f,
                    points: String(Math.max(1, parseInt(f.points, 10) || 1)),
                  }))
                }
              />
            </div>

            <div className="lg:col-span-2">
              <label className="mb-1 block text-xs font-semibold text-slate-500">
                Gambar soal (opsional)
                {editingId && (
                  <span className="font-normal text-slate-400">
                    {" "}
                    — kosongkan untuk mempertahankan gambar lama
                  </span>
                )}
              </label>
              <input
                type="file"
                accept="image/*"
                className="block w-full text-sm"
                onChange={(e) => setImage(e.target.files?.[0] ?? null)}
              />
            </div>

            <div className="flex flex-wrap gap-2 lg:col-span-2">
              <button
                className={btnCls()}
                onClick={save}
                disabled={busy || !subjectId}
              >
                {busy
                  ? "Menyimpan…"
                  : editingId
                    ? "Simpan Perubahan"
                    : "Simpan Soal"}
              </button>
              <label className={btnCls("ghost") + " cursor-pointer"}>
                Import Excel
                <input
                  type="file"
                  accept=".xlsx,.xls"
                  className="hidden"
                  onChange={(e) =>
                    e.target.files?.[0] && importXlsx(e.target.files[0])
                  }
                />
              </label>
              <button
                className={btnCls("ghost")}
                onClick={openDoc}
                disabled={!subjectId}
              >
                Import Word / Google Docs
              </button>
            </div>
          </div>
        </Card>

        <Card
          title={`Bank Soal Mapel Ini (${items.length})`}
          action={<Badge tone="blue">Total {totalPts} poin</Badge>}
        >
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b border-slate-200 text-left text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="pb-2 font-semibold">No</th>
                  <th className="pb-2 font-semibold">Soal</th>
                  <th className="pb-2 text-center font-semibold">Kunci</th>
                  <th className="pb-2 text-center font-semibold">Poin</th>
                  <th className="pb-2 text-right font-semibold">Aksi</th>
                </tr>
              </thead>
              <tbody>
                {items.map((q, i) => (
                  <tr
                    key={q.id}
                    className={`border-b border-slate-100 transition last:border-0 hover:bg-slate-50/70 ${
                      editingId === q.id ? "bg-brand/5" : ""
                    }`}
                  >
                    <td className="py-2.5 align-top text-slate-400">{i + 1}</td>
                    <td className="py-2.5 pr-4">
                      <p className="font-medium text-slate-800">{q.prompt}</p>
                      <ul className="mt-1 grid gap-x-4 gap-y-0.5 text-xs text-slate-500 sm:grid-cols-2">
                        {q.options.map((o) => (
                          <li key={o.key}>
                            <span className="font-semibold">{o.key}.</span>{" "}
                            {o.text}
                          </li>
                        ))}
                      </ul>
                      {q.image_url && (
                        <p className="mt-1 text-[11px] text-slate-400">
                          🖼 ada gambar
                        </p>
                      )}
                    </td>
                    <td className="py-2.5 text-center align-top">
                      <span className="rounded-md bg-brand/10 px-2 py-0.5 text-xs font-bold text-brand">
                        {q.answer_key?.key ?? "-"}
                      </span>
                    </td>
                    <td className="py-2.5 text-center align-top font-semibold text-slate-700">
                      {Number(q.points)}
                    </td>
                    <td className="py-2.5 text-right align-top">
                      <div className="flex justify-end gap-2">
                        <button
                          onClick={() => startEdit(q)}
                          className="tap rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                        >
                          Edit
                        </button>
                        <button
                          onClick={() => remove(q.id)}
                          className="tap rounded-lg border border-red-200 px-2.5 py-1 text-xs font-semibold text-red-600 hover:bg-red-50"
                        >
                          Hapus
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
                {!subjectId && (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-slate-400">
                      {noSubject
                        ? "Belum ada mapel ajar."
                        : "Pilih mapel terlebih dahulu."}
                    </td>
                  </tr>
                )}
                {subjectId && items.length === 0 && (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-slate-400">
                      Belum ada soal di mapel ini.
                    </td>
                  </tr>
                )}
              </tbody>
              {items.length > 0 && (
                <tfoot>
                  <tr>
                    <td
                      colSpan={3}
                      className="pt-3 text-right font-semibold text-slate-600"
                    >
                      Total poin mapel ini
                    </td>
                    <td className="pt-3 text-center text-base font-bold text-brand">
                      {totalPts}
                    </td>
                    <td />
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </Card>
      </div>

      {/* ===== Modal Impor Word / Google Docs ===== */}
      {docOpen && (
        <Modal onClose={() => !docBusy && setDocOpen(false)}>
          <div className="overflow-hidden rounded-3xl bg-white shadow-2xl ring-1 ring-slate-900/5">
            <div className="relative bg-gradient-to-br from-brand-dark via-brand to-indigo-500 px-6 pb-6 pt-5 text-white">
              <button
                onClick={() => setDocOpen(false)}
                disabled={docBusy}
                className="absolute right-4 top-4 grid h-8 w-8 place-items-center rounded-full bg-white/15 text-white transition hover:bg-white/25"
                aria-label="Tutup"
              >
                ✕
              </button>
              <p className="text-xs font-semibold uppercase tracking-wider text-indigo-100">
                Impor Soal
              </p>
              <h2 className="mt-1 text-xl font-bold">
                Import dari Word atau Google Docs
              </h2>
              <p className="mt-1 text-sm text-indigo-100">
                Soal akan masuk ke mapel: {subjectName}
              </p>
            </div>

            <div className="max-h-[70vh] space-y-5 overflow-y-auto px-6 py-6">
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                <p className="text-sm font-semibold text-slate-800">
                  1. Unduh template
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    onClick={downloadWordTemplate}
                    className="tap rounded-lg border border-brand/30 bg-white px-3 py-2 text-sm font-semibold text-brand hover:bg-brand/5"
                  >
                    ⬇ Word (.docx)
                  </button>
                  <button
                    onClick={downloadTxtTemplate}
                    className="tap rounded-lg border border-brand/30 bg-white px-3 py-2 text-sm font-semibold text-brand hover:bg-brand/5"
                  >
                    ⬇ Teks (.txt)
                  </button>
                  <button
                    onClick={downloadExcelTemplate}
                    className="tap rounded-lg border border-brand/30 bg-white px-3 py-2 text-sm font-semibold text-brand hover:bg-brand/5"
                  >
                    ⬇ Excel (.xlsx)
                  </button>
                </div>
                <p className="mt-2 text-xs text-slate-500">
                  Template Word dan teks berisi dua contoh soal. Hapus contoh
                  tersebut sebelum mengimpor.
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 p-4 text-xs text-slate-600">
                <p className="text-sm font-semibold text-slate-800">
                  2. Susun soal
                </p>
                <ul className="mt-2 list-disc space-y-1 pl-5">
                  {FORMAT_STEPS.map((step) => (
                    <li key={step}>{step}</li>
                  ))}
                </ul>
              </div>

              <div>
                <p className="text-sm font-semibold text-slate-800">
                  3. Unggah file
                </p>
                <input
                  type="file"
                  accept=".docx,.txt"
                  disabled={docBusy}
                  onChange={(e) =>
                    e.target.files?.[0] && readDoc(e.target.files[0])
                  }
                  className="mt-2 block w-full text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-brand file:px-4 file:py-2 file:text-white"
                />
                {docBusy && (
                  <p className="mt-3 text-sm text-slate-500">Membaca file…</p>
                )}
                {docErr && (
                  <p className="anim-shake mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                    {docErr}
                  </p>
                )}
              </div>

              {docItems.length > 0 && (
                <div>
                  <p className="mb-2 text-sm">
                    <span className="font-semibold text-slate-800">
                      {docName}
                    </span>
                    : {validDocs.length} soal siap
                    {docItems.length - validDocs.length > 0 && (
                      <span className="text-red-600">
                        {" "}
                        • {docItems.length - validDocs.length} perlu diperbaiki
                      </span>
                    )}
                  </p>
                  <div className="max-h-72 overflow-y-auto rounded-xl border border-slate-200">
                    <table className="w-full text-xs">
                      <thead className="sticky top-0 bg-slate-50 text-left text-slate-500">
                        <tr>
                          <th className="px-3 py-2 font-semibold">No</th>
                          <th className="px-3 py-2 font-semibold">Soal</th>
                          <th className="px-3 py-2 text-center font-semibold">
                            Kunci
                          </th>
                          <th className="px-3 py-2 text-center font-semibold">
                            Poin
                          </th>
                          <th className="px-3 py-2 font-semibold">Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {docItems.map((d) => (
                          <tr
                            key={d.no}
                            className="border-t border-slate-100 align-top"
                          >
                            <td className="px-3 py-2 text-slate-400">{d.no}</td>
                            <td className="px-3 py-2">
                              <p className="font-medium text-slate-800">
                                {d.prompt || "—"}
                              </p>
                              <p className="text-slate-500">
                                {d.options
                                  .map((o) => `${o.key}. ${o.text}`)
                                  .join("  ")}
                              </p>
                            </td>
                            <td className="px-3 py-2 text-center font-semibold">
                              {d.key || "-"}
                            </td>
                            <td className="px-3 py-2 text-center">
                              {d.points}
                            </td>
                            <td className="px-3 py-2">
                              {d.errors.length === 0 ? (
                                <span className="text-green-700">✓ Siap</span>
                              ) : (
                                <span className="text-red-600">
                                  {d.errors.join("; ")}
                                </span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2 border-t border-slate-100 bg-slate-50/70 px-6 py-4">
              <button
                className={btnCls("ghost")}
                onClick={() => setDocOpen(false)}
                disabled={docBusy}
              >
                Tutup
              </button>
              <button
                className={btnCls()}
                onClick={saveDoc}
                disabled={docBusy || validDocs.length === 0}
              >
                {docBusy ? "Menyimpan…" : `Simpan ${validDocs.length} Soal`}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}
