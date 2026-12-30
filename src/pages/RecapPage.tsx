import { useEffect, useMemo, useState } from "react";
import * as XLSX from "xlsx-js-style";
import autoTable from "jspdf-autotable";
import { supabase } from "../lib/supabase";
import { Card, PageHeader, btnCls, inputCls } from "../components/ui";

type ExamOpt = {
  id: string;
  title: string;
  class_id: string;
  subject_id: string | null;
  classes: { name: string } | null;
  subjects: { name: string } | null;
};
type Att = {
  score: number | null;
  status: string;
  submitted_at: string | null;
  profiles: { full_name: string; nis: string } | null;
};

const fmtDate = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString("id-ID") : "-";

export default function RecapPage() {
  const [exams, setExams] = useState<ExamOpt[]>([]);
  const [classId, setClassId] = useState("");
  const [subjectId, setSubjectId] = useState("");
  const [examId, setExamId] = useState("");
  const [atts, setAtts] = useState<Att[]>([]);
  const [totalPts, setTotalPts] = useState(0);
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    supabase
      .from("exams")
      .select("id,title,class_id,subject_id,classes(name),subjects(name)")
      .order("start_at", { ascending: false })
      .then(({ data }) => setExams((data ?? []) as unknown as ExamOpt[]));
  }, []);

  // Pilihan kelas dan mapel dibentuk dari ujian yang boleh dilihat (guru: hanya kelas dan mapel ajarnya)
  const classOpts = useMemo(() => {
    const m = new Map<string, string>();
    exams.forEach((x) => m.set(x.class_id, x.classes?.name ?? "-"));
    return Array.from(m, ([id, name]) => ({ id, name })).sort((a, b) =>
      a.name.localeCompare(b.name, "id"),
    );
  }, [exams]);

  const subjectOpts = useMemo(() => {
    const m = new Map<string, string>();
    exams
      .filter((x) => x.subject_id && (!classId || x.class_id === classId))
      .forEach((x) => m.set(x.subject_id!, x.subjects?.name ?? "-"));
    return Array.from(m, ([id, name]) => ({ id, name })).sort((a, b) =>
      a.name.localeCompare(b.name, "id"),
    );
  }, [exams, classId]);

  const examList = useMemo(
    () =>
      exams.filter(
        (x) =>
          (!classId || x.class_id === classId) &&
          (!subjectId || x.subject_id === subjectId),
      ),
    [exams, classId, subjectId],
  );

  // Reset mapel jika tidak tersedia untuk kelas yang dipilih
  useEffect(() => {
    if (subjectId && !subjectOpts.some((s) => s.id === subjectId))
      setSubjectId("");
  }, [subjectOpts, subjectId]);

  // Jika ujian yang dipilih tidak ada di daftar, pilih ujian pertama
  useEffect(() => {
    if (!examList.some((x) => x.id === examId))
      setExamId(examList[0]?.id ?? "");
  }, [examList, examId]);

  useEffect(() => {
    if (!examId) return setAtts([]);
    (async () => {
      const [a, q] = await Promise.all([
        supabase
          .from("exam_attempts")
          .select("score,status,submitted_at,profiles(full_name,nis)")
          .eq("exam_id", examId),
        supabase.from("questions").select("points").eq("exam_id", examId),
      ]);
      setAtts((a.data ?? []) as unknown as Att[]);
      setTotalPts(
        (q.data ?? []).reduce(
          (sum: number, x: { points: number }) => sum + Number(x.points),
          0,
        ),
      );
    })();
  }, [examId]);

  const exam = exams.find((x) => x.id === examId);

  // Urutkan dari nilai tertinggi; yang belum mengumpulkan di bawah
  const rows = useMemo(
    () =>
      atts
        .filter(
          (x) =>
            !search ||
            x.profiles?.full_name.toLowerCase().includes(search.toLowerCase()),
        )
        .sort((a, b) => (b.score ?? -1) - (a.score ?? -1))
        .map((x, i) => ({
          rank: i + 1,
          nis: x.profiles?.nis ?? "",
          name: x.profiles?.full_name ?? "",
          score: x.score,
          status: x.status === "submitted" ? "Selesai" : "Belum submit",
          submitted: x.submitted_at,
        })),
    [atts, search],
  );

  const submitted = atts.filter(
    (x) => x.status === "submitted" && x.score != null,
  );
  const scores = submitted.map((x) => Number(x.score));
  const avg = scores.length
    ? (scores.reduce((a, b) => a + b, 0) / scores.length).toFixed(1)
    : "-";
  const max = scores.length ? Math.max(...scores) : "-";
  const min = scores.length ? Math.min(...scores) : "-";

  const baseName = () =>
    `rekap-${exam?.classes?.name ?? "kelas"}-${exam?.subjects?.name ?? "mapel"}-${exam?.title ?? "ujian"}`;

  const exportXlsx = (ext: "xlsx" | "csv") => {
    if (ext === "csv") {
      const ws = XLSX.utils.json_to_sheet(
        rows.map((r) => ({
          Peringkat: r.rank,
          NIS: r.nis,
          Nama: r.name,
          "Nilai PG": r.score ?? "",
          "Total Poin PG": totalPts,
          Status: r.status,
          Dikumpulkan: fmtDate(r.submitted),
        })),
      );
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "Rekap");
      XLSX.writeFile(wb, `${baseName()}.csv`, { bookType: "csv" });
      return;
    }

    const TABLE_HEAD = 10; // baris header tabel (1-based)
    const lastRow = TABLE_HEAD + rows.length;

    const aoa: (string | number)[][] = [
      ["REKAP NILAI UJIAN"],
      [`Ujian: ${exam?.title ?? "-"}`],
      [`Kelas: ${exam?.classes?.name ?? "-"}`],
      [`Mapel: ${exam?.subjects?.name ?? "-"}`],
      [
        `Total poin PG: ${totalPts}`,
        "",
        "",
        `Dicetak: ${new Date().toLocaleString("id-ID")}`,
      ],
      [],
      ["Peserta selesai", "Rata-rata", "Tertinggi", "Terendah"],
      [submitted.length, avg === "-" ? "-" : Number(avg), max, min],
      [],
      [
        "Peringkat",
        "NIS",
        "Nama",
        "Nilai PG",
        "Total Poin PG",
        "Status",
        "Dikumpulkan",
      ],
      ...rows.map((r) => [
        r.rank,
        r.nis,
        r.name,
        r.score ?? "-",
        totalPts,
        r.status,
        fmtDate(r.submitted),
      ]),
    ];

    const ws: any = XLSX.utils.aoa_to_sheet(aoa);

    const thin = { style: "thin", color: { rgb: "CBD5E1" } };
    const border = { top: thin, bottom: thin, left: thin, right: thin };
    const set = (addr: string, st: Record<string, any>) => {
      if (!ws[addr]) ws[addr] = { t: "s", v: "" };
      ws[addr].s = { ...(ws[addr].s ?? {}), ...st };
    };
    const HEAD = {
      font: { bold: true, color: { rgb: "FFFFFF" } },
      fill: { fgColor: { rgb: "1E2A8A" } },
      alignment: { horizontal: "center", vertical: "center", wrapText: true },
      border,
    };
    const COLS = ["A", "B", "C", "D", "E", "F", "G"];

    // Judul dan informasi ujian
    set("A1", {
      font: { bold: true, sz: 14, color: { rgb: "1E2A8A" } },
      alignment: { horizontal: "center", vertical: "center" },
    });
    ["A2", "A3", "A4", "A5"].forEach((a) =>
      set(a, { font: { sz: 11, color: { rgb: "334155" } } }),
    );
    set("D5", {
      font: { sz: 11, color: { rgb: "334155" } },
      alignment: { horizontal: "right" },
    });

    // Ringkasan
    ["A7", "B7", "C7", "D7"].forEach((a) => set(a, HEAD));
    ["A8", "B8", "C8", "D8"].forEach((a) =>
      set(a, {
        font: { bold: true, sz: 13, color: { rgb: "0F172A" } },
        alignment: { horizontal: "center", vertical: "center" },
        border,
      }),
    );

    // Header tabel
    COLS.forEach((col) => set(`${col}${TABLE_HEAD}`, HEAD));

    // Isi tabel: baris bergantian, nama rata kiri, nilai ditebalkan
    rows.forEach((_, i) => {
      const R = TABLE_HEAD + 1 + i;
      COLS.forEach((col) => {
        set(`${col}${R}`, {
          border,
          alignment: {
            horizontal: col === "C" ? "left" : "center",
            vertical: "center",
          },
          ...(i % 2 === 1 ? { fill: { fgColor: { rgb: "F5F7FB" } } } : {}),
          ...(col === "D"
            ? { font: { bold: true, color: { rgb: "1E2A8A" } } }
            : {}),
        });
      });
    });

    // Lebar kolom, gabungan sel judul, tinggi baris judul
    ws["!cols"] = [
      { wch: 10 },
      { wch: 14 },
      { wch: 34 },
      { wch: 12 },
      { wch: 15 },
      { wch: 16 },
      { wch: 20 },
    ];
    ws["!rows"] = [{ hpt: 24 }];
    ws["!merges"] = [
      { s: { r: 0, c: 0 }, e: { r: 0, c: 6 } },
      { s: { r: 1, c: 0 }, e: { r: 1, c: 6 } },
      { s: { r: 2, c: 0 }, e: { r: 2, c: 6 } },
      { s: { r: 3, c: 0 }, e: { r: 3, c: 6 } },
      { s: { r: 4, c: 0 }, e: { r: 4, c: 2 } },
      { s: { r: 4, c: 3 }, e: { r: 4, c: 6 } },
    ];

    // Header tabel tetap terlihat saat di-scroll, dan ada filter otomatis
    ws["!views"] = [
      {
        state: "frozen",
        ySplit: TABLE_HEAD,
        topLeftCell: `A${TABLE_HEAD + 1}`,
        activePane: "bottomLeft",
      },
    ];
    ws["!autofilter"] = { ref: `A${TABLE_HEAD}:G${lastRow}` };

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Rekap");
    XLSX.writeFile(wb, `${baseName()}.xlsx`, { cellStyles: true });
  };
  const exportPdf = async () => {
    setBusy(true);
    const { jsPDF: JsPDF } = await import("jspdf");
    const doc = new JsPDF({
      orientation: "portrait",
      unit: "mm",
      format: "a4",
    });
    const pageW = doc.internal.pageSize.getWidth();
    const pageH = doc.internal.pageSize.getHeight();

    // Kop
    doc.setFillColor(29, 78, 216);
    doc.rect(0, 0, pageW, 22, "F");
    doc.setTextColor(255, 255, 255);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(15);
    doc.text("REKAP NILAI UJIAN", 14, 13);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.text("CBT Sekolah", pageW - 14, 13, { align: "right" });

    // Informasi ujian
    doc.setTextColor(30, 41, 59);
    doc.setFontSize(10);
    const info: [string, string][] = [
      ["Ujian", exam?.title ?? "-"],
      ["Mapel", exam?.subjects?.name ?? "-"],
      ["Kelas", exam?.classes?.name ?? "-"],
      ["Dicetak", new Date().toLocaleString("id-ID")],
    ];
    let y = 31;
    info.forEach(([k, v]) => {
      doc.setFont("helvetica", "bold");
      doc.text(k, 14, y);
      doc.setFont("helvetica", "normal");
      doc.text(`: ${v}`, 42, y);
      y += 6;
    });

    // Ringkasan
    doc.setFillColor(241, 245, 249);
    doc.roundedRect(pageW - 14 - 70, 27, 70, 24, 3, 3, "F");
    doc.setFontSize(9);
    doc.text(`Peserta selesai : ${submitted.length}`, pageW - 14 - 65, 34);
    doc.text(`Rata-rata         : ${avg}`, pageW - 14 - 65, 40);
    doc.text(`Tertinggi / Terendah : ${max} / ${min}`, pageW - 14 - 65, 46);

    autoTable(doc, {
      startY: 58,
      head: [
        [
          "Peringkat",
          "NIS",
          "Nama",
          "Nilai PG",
          "Total PG",
          "Status",
          "Dikumpulkan",
        ],
      ],
      body: rows.map((r) => [
        String(r.rank),
        r.nis,
        r.name,
        r.score != null ? String(r.score) : "-",
        String(totalPts),
        r.status,
        fmtDate(r.submitted),
      ]),
      theme: "striped",
      headStyles: {
        fillColor: [29, 78, 216],
        textColor: 255,
        halign: "center",
        valign: "middle",
        fontStyle: "bold",
      },
      styles: {
        fontSize: 9,
        cellPadding: 2.6,
        valign: "middle",
        textColor: [30, 41, 59],
      },
      alternateRowStyles: { fillColor: [248, 250, 252] },
      columnStyles: {
        0: { halign: "center", cellWidth: 20 },
        1: { cellWidth: 24 },
        3: { halign: "center", cellWidth: 20, fontStyle: "bold" },
        4: { halign: "center", cellWidth: 20 },
        5: { halign: "center", cellWidth: 26 },
        6: { cellWidth: 34 },
      },
      margin: { left: 14, right: 14, bottom: 16 },
      didDrawPage: () => {
        doc.setFontSize(8);
        doc.setTextColor(120, 130, 145);
        doc.text(`Halaman ${doc.getNumberOfPages()}`, pageW - 14, pageH - 8, {
          align: "right",
        });
        doc.text("Dokumen ini dibuat otomatis oleh CBT Sekolah", 14, pageH - 8);
      },
    });

    // Tanda tangan
    const finalY = (doc as any).lastAutoTable?.finalY ?? 120;
    const sigY = Math.min(finalY + 18, pageH - 40);
    doc.setFontSize(10);
    doc.setTextColor(30, 41, 59);
    doc.text(
      `Mengetahui, ${new Date().toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" })}`,
      pageW - 14,
      sigY,
      { align: "right" },
    );
    doc.text("Guru Mata Pelajaran", pageW - 14, sigY + 6, { align: "right" });
    doc.text("(………………………………)", pageW - 14, sigY + 30, { align: "right" });

    doc.save(`${baseName()}.pdf`);
    setBusy(false);
  };

  return (
    <>
      <PageHeader
        title="Rekap & Ekspor Nilai"
        subtitle="Peringkat siswa per kelas dan mapel. Guru hanya melihat kelas dan mapel yang diajarnya."
        actions={
          <div className="flex flex-wrap gap-2">
            <select
              className={inputCls + " w-44"}
              value={classId}
              onChange={(e) => setClassId(e.target.value)}
            >
              <option value="">Semua kelas</option>
              {classOpts.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <select
              className={inputCls + " w-44"}
              value={subjectId}
              onChange={(e) => setSubjectId(e.target.value)}
              disabled={subjectOpts.length === 0}
            >
              <option value="">Semua mapel</option>
              {subjectOpts.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
            <select
              className={inputCls + " w-72"}
              value={examId}
              onChange={(e) => setExamId(e.target.value)}
            >
              {examList.length === 0 && (
                <option value="">Belum ada ujian</option>
              )}
              {examList.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.title} — {x.subjects?.name ?? "-"} •{" "}
                  {x.classes?.name ?? "-"}
                </option>
              ))}
            </select>
            <button
              className={btnCls()}
              onClick={exportPdf}
              disabled={!rows.length || busy}
            >
              {busy ? "Membuat PDF…" : "Export PDF"}
            </button>
            <button
              className={btnCls("ghost")}
              onClick={() => exportXlsx("xlsx")}
              disabled={!rows.length}
            >
              Excel
            </button>
            <button
              className={btnCls("ghost")}
              onClick={() => exportXlsx("csv")}
              disabled={!rows.length}
            >
              CSV
            </button>
          </div>
        }
      />

      <div className="mb-6 grid gap-4 sm:grid-cols-4">
        {[
          { label: "Peserta selesai", value: submitted.length },
          { label: "Rata-rata", value: avg },
          { label: "Tertinggi", value: max },
          { label: "Terendah", value: min },
        ].map((s) => (
          <div
            key={s.label}
            className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
          >
            <p className="text-xs text-slate-500">{s.label}</p>
            <p className="mt-1 text-2xl font-bold text-slate-900">{s.value}</p>
          </div>
        ))}
      </div>

      <Card>
        <input
          className={inputCls + " mb-4 max-w-sm"}
          placeholder="Cari nama siswa…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b border-slate-200 text-left text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="pb-2 font-semibold">#</th>
                <th className="pb-2 font-semibold">NIS</th>
                <th className="pb-2 font-semibold">Nama</th>
                <th className="pb-2 text-center font-semibold">Nilai PG</th>
                <th className="pb-2 text-center font-semibold">Total PG</th>
                <th className="pb-2 font-semibold">Status</th>
                <th className="pb-2 font-semibold">Dikumpulkan</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr
                  key={r.nis + r.name}
                  className="border-b border-slate-100 transition last:border-0 hover:bg-slate-50/70"
                >
                  <td className="py-2.5 text-slate-400">{r.rank}</td>
                  <td className="py-2.5 font-mono text-xs">{r.nis}</td>
                  <td className="py-2.5 font-medium text-slate-800">
                    {r.name}
                  </td>
                  <td className="py-2.5 text-center font-bold text-brand">
                    {r.score ?? "-"}
                  </td>
                  <td className="py-2.5 text-center text-slate-500">
                    {totalPts}
                  </td>
                  <td className="py-2.5">{r.status}</td>
                  <td className="py-2.5 text-slate-500">
                    {fmtDate(r.submitted)}
                  </td>
                </tr>
              ))}
              {rows.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-6 text-center text-slate-400">
                    Belum ada data.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}
