import { Document, Packer, Paragraph, TextRun } from "docx";
import * as XLSX from "xlsx";
import mammoth from "mammoth";

export type ParsedQ = {
  no: number;
  prompt: string;
  options: { key: string; text: string }[];
  key: string;
  points: number;
  errors: string[];
};

type Draft = {
  prompt: string;
  options: { key: string; text: string }[];
  key: string;
  points: number | null;
};

const RE_Q = /^\s*\d+[.)]\s*(.*)$/;
const RE_OPT = /^\s*([A-Ea-e])[.)]\s*(.*)$/;
const RE_KEY = /^\s*kunci(?:\s+jawaban)?\s*[:=]\s*([A-Ea-e])\s*$/i;
const RE_POIN = /^\s*poin\s*[:=]\s*(\d+)\s*$/i;

function finish(d: Draft, no: number): ParsedQ {
  const errors: string[] = [];
  const keys = d.options.map((o) => o.key);
  if (!d.prompt.trim()) errors.push("Teks soal kosong");
  if (d.options.length < 2) errors.push("Minimal 2 opsi (A dan B)");
  d.options.forEach((o) => {
    if (!o.text.trim()) errors.push(`Opsi ${o.key} kosong`);
  });
  if (new Set(keys).size !== keys.length)
    errors.push("Ada huruf opsi yang ganda");
  if (!d.key) errors.push('Kunci jawaban belum ada (tulis "Kunci: A")');
  else if (!keys.includes(d.key))
    errors.push(`Kunci ${d.key} tidak ada di opsi`);
  const points = d.points ?? 1;
  if (points < 1) errors.push("Poin minimal 1");
  return {
    no,
    prompt: d.prompt.trim(),
    options: d.options,
    key: d.key,
    points,
    errors,
  };
}

// Membaca teks berformat: nomor + teks soal, opsi A-E, baris "Kunci: X", baris "Poin: n"
export function parseQuestionText(raw: string): ParsedQ[] {
  const lines = raw
    .replace(/\r/g, "")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);

  const out: ParsedQ[] = [];
  let cur: Draft | null = null;

  const flush = () => {
    if (cur) out.push(finish(cur, out.length + 1));
  };

  for (const line of lines) {
    const q = line.match(RE_Q);
    if (q) {
      flush();
      cur = { prompt: q[1], options: [], key: "", points: null };
      continue;
    }
    // Baris sebelum soal pertama (judul, petunjuk) diabaikan
    if (!cur) continue;

    const k = line.match(RE_KEY);
    if (k) {
      cur.key = k[1].toUpperCase();
      continue;
    }
    const p = line.match(RE_POIN);
    if (p) {
      cur.points = parseInt(p[1], 10);
      continue;
    }
    const o = line.match(RE_OPT);
    if (o) {
      cur.options.push({ key: o[1].toUpperCase(), text: o[2].trim() });
      continue;
    }
    // Baris lanjutan: menyambung teks soal, atau teks opsi terakhir
    if (cur.options.length === 0) cur.prompt += " " + line;
    else cur.options[cur.options.length - 1].text += " " + line;
  }
  flush();
  return out;
}

export async function readWordFile(file: File): Promise<string> {
  const { value } = await mammoth.extractRawText({
    arrayBuffer: await file.arrayBuffer(),
  });
  return value;
}

function saveBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const PETUNJUK = [
  "TEMPLATE IMPOR SOAL PILIHAN GANDA",
  "",
  "Cara pengisian:",
  "Setiap soal diawali nomor, lalu teks soal. Contoh: 1. Teks soal di sini.",
  "Opsi jawaban memakai huruf A sampai E diikuti titik. Contoh: A. Pilihan pertama.",
  "Minimal dua opsi (A dan B), maksimal lima opsi (A sampai E).",
  "Baris Kunci berisi huruf jawaban yang benar. Contoh: Kunci: B.",
  "Baris Poin berisi angka bulat minimal 1. Contoh: Poin: 2. Jika dihapus, poin dianggap 1.",
  "Pisahkan setiap soal dengan satu baris kosong.",
  "",
  "Google Docs: File > Download > Microsoft Word (.docx) atau Plain text (.txt), lalu unggah di Bank Soal.",
  "",
  "CONTOH (hapus bagian ini sebelum mengimpor):",
  "",
];

const CONTOH = [
  "1. Ibu kota Indonesia adalah ...",
  "A. Bandung",
  "B. Jakarta",
  "C. Surabaya",
  "D. Medan",
  "Kunci: B",
  "Poin: 2",
  "",
  "2. Hasil dari 5 x 4 adalah ...",
  "A. 9",
  "B. 20",
  "C. 45",
  "Kunci: B",
  "Poin: 1",
];

const para = (text: string, bold = false) =>
  new Paragraph({
    children: [new TextRun({ text, bold, size: 22 })],
    spacing: { after: 100 },
  });

export async function downloadWordTemplate() {
  const children = [
    ...PETUNJUK.map((t, i) => para(t, i === 0)),
    ...CONTOH.map((t) => para(t)),
  ];
  const doc = new Document({ sections: [{ children }] });
  saveBlob(await Packer.toBlob(doc), "template_soal.docx");
}

export function downloadTxtTemplate() {
  const text = [...PETUNJUK, ...CONTOH].join("\r\n");
  saveBlob(
    new Blob(["\uFEFF" + text], { type: "text/plain;charset=utf-8" }),
    "template_soal.txt",
  );
}

export function downloadExcelTemplate() {
  const rows = [
    ["prompt", "A", "B", "C", "D", "E", "kunci", "poin"],
    [
      "Ibu kota Indonesia adalah ...",
      "Bandung",
      "Jakarta",
      "Surabaya",
      "Medan",
      "",
      "B",
      2,
    ],
    ["Hasil dari 5 x 4 adalah ...", "9", "20", "45", "", "", "B", 1],
  ];
  const ws = XLSX.utils.aoa_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Soal");
  XLSX.writeFile(wb, "template_soal.xlsx");
}
