import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { supabase } from "../lib/supabase";
import { Card, PageHeader, Badge, btnCls, inputCls } from "../components/ui";

type Role = "student" | "teacher";
type User = {
  id: string;
  role: Role;
  full_name: string;
  nis: string | null;
  email: string;
  classes: { name: string } | null;
  rooms: { name: string } | null;
};
type Editing = {
  id: string;
  role: Role;
  full_name: string;
  nis: string;
  email: string;
  class_name: string;
  room_name: string;
  password: string;
  class_ids: string[];
  subject_ids: string[];
};
type AddForm = {
  role: Role;
  full_name: string;
  nis: string;
  email: string;
  class_name: string;
  room_name: string;
  password: string;
  class_ids: string[];
  subject_ids: string[];
};
type Msg = { ok: boolean; text: string };
type ImportResult = { ok: boolean; text: string; errors: string[] };
type ApiResult = { nis?: string; email?: string; ok: boolean; error?: string };
type Filter = "semua" | Role;
type Opt = { id: string; name: string };

const EMPTY_ADD: AddForm = {
  role: "student",
  full_name: "",
  nis: "",
  email: "",
  class_name: "",
  room_name: "",
  password: "",
  class_ids: [],
  subject_ids: [],
};

const ROLE_LABEL: Record<Role, string> = { student: "Siswa", teacher: "Guru" };

// Ambil pesan error asli dari Edge Function
async function fnError(error: any): Promise<string> {
  try {
    const body = await error.context?.json();
    if (body?.error) return body.error;
  } catch {
    /* abaikan */
  }
  return error?.message ?? "Terjadi kesalahan";
}

function saveCsv(rows: string[], filename: string) {
  const blob = new Blob(["\uFEFF" + rows.join("\r\n") + "\r\n"], {
    type: "text/csv;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function downloadStudentTemplate() {
  saveCsv(
    [
      "nis,nama,kelas,password,ruang",
      "2024001,Budi Santoso,X TKL 1,siswa123,R 1",
      "2024002,Siti Aminah,X TKL 1,siswa456,R 1",
      "2024003,Rizky Pratama,X TKL 2,siswa789,",
    ],
    "template_import_siswa.csv",
  );
}

function downloadTeacherTemplate() {
  saveCsv(
    [
      "nip,nama,password",
      "198701012010011001,Ibu Sari,guru123",
      "198702022011022002,Pak Andi,guru456",
    ],
    "template_import_guru.csv",
  );
}

const resultLabel = (r: ApiResult) =>
  r.nis ? `NIS ${r.nis}` : `Email ${r.email ?? "-"}`;

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <label className="mb-1 block text-xs font-semibold text-slate-500">
        {label}
      </label>
      {children}
    </div>
  );
}

// Pilihan berbentuk chip (bisa lebih dari satu)
function ChipPicker({
  label,
  items,
  value,
  onChange,
  emptyText,
}: {
  label: string;
  items: Opt[];
  value: string[];
  onChange: (v: string[]) => void;
  emptyText: string;
}) {
  const toggle = (id: string) =>
    onChange(
      value.includes(id) ? value.filter((x) => x !== id) : [...value, id],
    );

  return (
    <div>
      <div className="mb-1 flex items-center justify-between">
        <label className="text-xs font-semibold text-slate-500">{label}</label>
        <span className="text-xs text-slate-400">{value.length} dipilih</span>
      </div>
      {items.length === 0 ? (
        <p className="text-xs text-slate-400">{emptyText}</p>
      ) : (
        <div className="flex flex-wrap gap-2 rounded-xl border border-slate-200 bg-slate-50 p-2">
          {items.map((c) => {
            const on = value.includes(c.id);
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => toggle(c.id)}
                className={`tap rounded-full border px-3 py-1 text-xs font-semibold transition ${
                  on
                    ? "border-brand bg-brand text-white"
                    : "border-slate-300 bg-white text-slate-600 hover:border-brand/50"
                }`}
              >
                {c.name}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

// Kerangka modal: dirender ke document.body agar tidak terpotong oleh wrapper halaman
function ModalShell({
  onClose,
  size = "lg",
  children,
}: {
  onClose: () => void;
  size?: "md" | "lg";
  children: ReactNode;
}) {
  return createPortal(
    <div
      className="anim-fade-in fixed inset-0 z-[100] flex overflow-y-auto bg-slate-900/50 p-4 py-8 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className={`anim-fade-up m-auto w-full ${size === "lg" ? "max-w-lg" : "max-w-md"}`}
        onClick={(e) => e.stopPropagation()}
      >
        {children}
      </div>
    </div>,
    document.body,
  );
}

function ModalHeader({
  eyebrow,
  title,
  subtitle,
  onClose,
  disabled,
}: {
  eyebrow: string;
  title: string;
  subtitle: string;
  onClose: () => void;
  disabled?: boolean;
}) {
  return (
    <div className="relative bg-gradient-to-br from-brand-dark via-brand to-indigo-500 px-6 pb-6 pt-5 text-white">
      <button
        onClick={onClose}
        disabled={disabled}
        className="absolute right-4 top-4 grid h-8 w-8 place-items-center rounded-full bg-white/15 text-white transition hover:bg-white/25"
        aria-label="Tutup"
      >
        ✕
      </button>
      <p className="text-xs font-semibold uppercase tracking-wider text-indigo-100">
        {eyebrow}
      </p>
      <h2 className="mt-1 text-xl font-bold">{title}</h2>
      <p className="mt-1 text-sm text-indigo-100">{subtitle}</p>
    </div>
  );
}

// Sinkronkan tabel penghubung guru (kelas atau mapel): hapus yang dilepas, tambah yang baru
async function syncLinks(
  table: "teacher_classes" | "teacher_subjects",
  col: "class_id" | "subject_id",
  teacherId: string,
  next: string[],
  prev: string[],
) {
  const add = next.filter((x) => !prev.includes(x));
  const remove = prev.filter((x) => !next.includes(x));
  if (remove.length) {
    const { error } = await supabase
      .from(table)
      .delete()
      .eq("teacher_id", teacherId)
      .in(col, remove);
    if (error) throw error;
  }
  if (add.length) {
    const { error } = await supabase
      .from(table)
      .insert(add.map((v) => ({ teacher_id: teacherId, [col]: v })));
    if (error) throw error;
  }
}

export default function UsersPage() {
  const [users, setUsers] = useState<User[]>([]);
  const [classes, setClasses] = useState<Opt[]>([]);
  const [subjects, setSubjects] = useState<Opt[]>([]);
  const [rooms, setRooms] = useState<Opt[]>([]);
  const [teachClassMap, setTeachClassMap] = useState<Record<string, string[]>>(
    {},
  );
  const [teachSubjMap, setTeachSubjMap] = useState<Record<string, string[]>>(
    {},
  );
  const [isAdmin, setIsAdmin] = useState(false);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<Filter>("semua");
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<Editing | null>(null);
  const [deleting, setDeleting] = useState<User | null>(null);
  const [resetResult, setResetResult] = useState<{
    name: string;
    password: string;
  } | null>(null);
  const [adding, setAdding] = useState(false);
  const [addForm, setAddForm] = useState<AddForm>(EMPTY_ADD);
  const [addErr, setAddErr] = useState("");
  const [importing, setImporting] = useState(false);
  const [importRole, setImportRole] = useState<Role>("student");
  const [importBusy, setImportBusy] = useState(false);
  const [importResult, setImportResult] = useState<ImportResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<Msg | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const [u, c, s, r, tc, ts] = await Promise.all([
      supabase.functions.invoke("manage-users", { body: { action: "list" } }),
      supabase.from("classes").select("id,name").order("name"),
      supabase.from("subjects").select("id,name").order("name"),
      supabase.from("rooms").select("id,name").order("name"),
      supabase.from("teacher_classes").select("teacher_id,class_id"),
      supabase.from("teacher_subjects").select("teacher_id,subject_id"),
    ]);
    if (u.error)
      setMsg({
        ok: false,
        text: "Gagal memuat pengguna: " + (await fnError(u.error)),
      });
    else setUsers((u.data?.users ?? []) as User[]);

    const cm: Record<string, string[]> = {};
    (tc.data ?? []).forEach((x: { teacher_id: string; class_id: string }) => {
      (cm[x.teacher_id] ??= []).push(x.class_id);
    });
    const sm: Record<string, string[]> = {};
    (ts.data ?? []).forEach((x: { teacher_id: string; subject_id: string }) => {
      (sm[x.teacher_id] ??= []).push(x.subject_id);
    });
    setTeachClassMap(cm);
    setTeachSubjMap(sm);
    setClasses(c.data ?? []);
    setSubjects(s.data ?? []);
    setRooms(r.data ?? []);
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
    (async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) return;
      const { data } = await supabase
        .from("profiles")
        .select("role")
        .eq("id", user.id)
        .maybeSingle();
      setIsAdmin(data?.role === "admin");
    })();
  }, [load]);

  const nameOf = (list: Opt[], id: string) =>
    list.find((x) => x.id === id)?.name ?? "";
  const namesOf = (list: Opt[], ids: string[] | undefined) =>
    (ids ?? [])
      .map((id) => nameOf(list, id))
      .filter(Boolean)
      .join(", ") || "-";

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users.filter(
      (u) =>
        (filter === "semua" || u.role === filter) &&
        (!q ||
          u.full_name.toLowerCase().includes(q) ||
          (u.nis ?? "").toLowerCase().includes(q) ||
          u.email.toLowerCase().includes(q)),
    );
  }, [users, filter, search]);

  // ===== Tambah =====
  const openAdd = () => {
    setMsg(null);
    setAddErr("");
    setAddForm({ ...EMPTY_ADD, class_ids: [], subject_ids: [] });
    setAdding(true);
  };

  const submitAdd = async () => {
    const f = addForm;
    if (!f.full_name.trim()) return setAddErr("Nama wajib diisi.");
    if (f.role === "student") {
      if (!f.nis.trim()) return setAddErr("NIS wajib diisi.");
      if (!f.class_name.trim()) return setAddErr("Kelas wajib diisi.");
    } else if (!f.nis.trim()) {
      return setAddErr("NIP wajib diisi.");
    }
    if (f.password.length < 6) return setAddErr("Password minimal 6 karakter.");

    setBusy(true);
    setAddErr("");
    const { data, error } = await supabase.functions.invoke("manage-users", {
      body: {
        action: "create",
        role: f.role,
        full_name: f.full_name.trim(),
        nis: f.nis.trim(),
        email: f.email.trim(),
        class_name: f.class_name.trim(),
        room_name: f.room_name.trim(),
        password: f.password,
      },
    });
    if (error) {
      setBusy(false);
      return setAddErr(await fnError(error));
    }
    if (data?.error) {
      setBusy(false);
      return setAddErr(data.error);
    }

    setAdding(false);
    if (f.role === "teacher" && data?.id) {
      try {
        await syncLinks(
          "teacher_classes",
          "class_id",
          data.id,
          f.class_ids,
          [],
        );
        await syncLinks(
          "teacher_subjects",
          "subject_id",
          data.id,
          f.subject_ids,
          [],
        );
      } catch (e) {
        setBusy(false);
        setMsg({
          ok: false,
          text: `Guru ${f.full_name.trim()} dibuat, tetapi kelas/mapel ajar gagal disimpan: ${(e as Error).message}`,
        });
        return load();
      }
    }
    setBusy(false);
    setMsg({
      ok: true,
      text: `${ROLE_LABEL[f.role]} ${f.full_name.trim()} berhasil ditambahkan.`,
    });
    load();
  };

  // ===== Import CSV =====
  const openImport = () => {
    setMsg(null);
    setImportResult(null);
    setImportRole("student");
    setImporting(true);
  };

  const importCsv = async (file: File) => {
    setImportBusy(true);
    setImportResult(null);
    const text = (await file.text()).replace(/^\uFEFF/, "");
    const lines = text
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    if (importRole === "student") {
      const rows = lines
        .filter((l, i) => !(i === 0 && /^nis/i.test(l)))
        .map((l) => {
          const [nis, full_name, class_name, password, room_name] = l
            .split(",")
            .map((x) => (x ?? "").trim());
          return {
            nis,
            full_name,
            class_name,
            password,
            room_name: room_name ?? "",
          };
        });

      if (rows.length === 0) {
        setImportBusy(false);
        return setImportResult({
          ok: false,
          text: "File kosong atau tidak berisi data siswa.",
          errors: [],
        });
      }

      const { data, error } = await supabase.functions.invoke(
        "import-students",
        {
          body: { students: rows },
        },
      );
      setImportBusy(false);
      if (error)
        return setImportResult({
          ok: false,
          text: await fnError(error),
          errors: [],
        });
      if (data?.error)
        return setImportResult({ ok: false, text: data.error, errors: [] });

      const results = data.results as ApiResult[];
      const okCount = results.filter((r) => r.ok).length;
      const failed = results.filter((r) => !r.ok);
      setImportResult({
        ok: failed.length === 0,
        text: `Berhasil ${okCount} dari ${rows.length} siswa.`,
        errors: failed.map((r) => `${resultLabel(r)}: ${r.error}`),
      });
    } else {
      const rows = lines
        .filter((l, i) => !(i === 0 && /^nip/i.test(l)))
        .map((l) => {
          const [nip, full_name, password] = l
            .split(",")
            .map((x) => (x ?? "").trim());
          return { nip, full_name, password };
        });

      if (rows.length === 0) {
        setImportBusy(false);
        return setImportResult({
          ok: false,
          text: "File kosong atau tidak berisi data guru.",
          errors: [],
        });
      }

      const { data, error } = await supabase.functions.invoke("manage-users", {
        body: { action: "import_teachers", teachers: rows },
      });
      setImportBusy(false);
      if (error)
        return setImportResult({
          ok: false,
          text: await fnError(error),
          errors: [],
        });
      if (data?.error)
        return setImportResult({ ok: false, text: data.error, errors: [] });

      const results = data.results as ApiResult[];
      const okCount = results.filter((r) => r.ok).length;
      const failed = results.filter((r) => !r.ok);
      setImportResult({
        ok: failed.length === 0,
        text: `Berhasil ${okCount} dari ${rows.length} guru.`,
        errors: failed.map((r) => `${resultLabel(r)}: ${r.error}`),
      });
    }

    load();
  };

  // ===== Edit =====
  const openEdit = (u: User) => {
    setMsg(null);
    setEditing({
      id: u.id,
      role: u.role,
      full_name: u.full_name,
      nis: u.nis ?? "",
      email: u.email,
      class_name: u.classes?.name ?? "",
      room_name: u.rooms?.name ?? "",
      password: "",
      class_ids: teachClassMap[u.id] ?? [],
      subject_ids: teachSubjMap[u.id] ?? [],
    });
  };

  const save = async () => {
    if (!editing) return;
    if (!editing.full_name.trim())
      return setMsg({ ok: false, text: "Nama wajib diisi." });
    if (editing.role === "student") {
      if (!editing.nis.trim())
        return setMsg({ ok: false, text: "NIS wajib diisi." });
      if (!editing.class_name.trim())
        return setMsg({ ok: false, text: "Kelas wajib diisi." });
    } else if (!editing.nis.trim()) {
      return setMsg({ ok: false, text: "NIP wajib diisi." });
    }
    if (editing.password && editing.password.length < 6) {
      return setMsg({ ok: false, text: "Password baru minimal 6 karakter." });
    }

    const body: Record<string, unknown> = {
      action: "update",
      id: editing.id,
      full_name: editing.full_name,
    };
    if (editing.role === "student") {
      body.nis = editing.nis;
      body.class_name = editing.class_name;
      body.room_name = editing.room_name;
    } else {
      body.nis = editing.nis;
    }
    if (editing.password) body.password = editing.password;

    setBusy(true);
    setMsg(null);
    const { data, error } = await supabase.functions.invoke("manage-users", {
      body,
    });
    if (error) {
      setBusy(false);
      return setMsg({ ok: false, text: await fnError(error) });
    }
    if (data?.error) {
      setBusy(false);
      return setMsg({ ok: false, text: data.error });
    }

    if (editing.role === "teacher" && isAdmin) {
      try {
        await syncLinks(
          "teacher_classes",
          "class_id",
          editing.id,
          editing.class_ids,
          teachClassMap[editing.id] ?? [],
        );
        await syncLinks(
          "teacher_subjects",
          "subject_id",
          editing.id,
          editing.subject_ids,
          teachSubjMap[editing.id] ?? [],
        );
      } catch (e) {
        setBusy(false);
        return setMsg({
          ok: false,
          text:
            "Data disimpan, tetapi kelas/mapel ajar gagal: " +
            (e as Error).message,
        });
      }
    }

    setBusy(false);
    setEditing(null);
    setMsg({ ok: true, text: "Data pengguna berhasil diperbarui." });
    load();
  };

  // ===== Reset password =====
  const resetPassword = async (u: User) => {
    setBusy(true);
    setMsg(null);
    const { data, error } = await supabase.functions.invoke("manage-users", {
      body: { action: "reset_password", id: u.id },
    });
    setBusy(false);
    if (error || data?.error) {
      return setMsg({
        ok: false,
        text: data?.error ?? (await fnError(error)),
      });
    }
    setResetResult({ name: u.full_name, password: data.password });
  };
  // ===== Hapus =====
  const remove = async () => {
    if (!deleting) return;
    setBusy(true);
    setMsg(null);
    const { data, error } = await supabase.functions.invoke("manage-users", {
      body: { action: "delete", id: deleting.id },
    });
    setBusy(false);
    if (error) {
      setDeleting(null);
      return setMsg({ ok: false, text: await fnError(error) });
    }
    if (data?.error) {
      setDeleting(null);
      return setMsg({ ok: false, text: data.error });
    }
    setMsg({ ok: true, text: `Akun ${deleting.full_name} telah dihapus.` });
    setDeleting(null);
    load();
  };

  const filterBtn = (f: Filter, label: string) => (
    <button
      onClick={() => setFilter(f)}
      className={`tap rounded-lg px-3 py-1.5 text-sm font-medium transition ${
        filter === f
          ? "bg-brand text-white"
          : "border border-slate-300 bg-white text-slate-600 hover:bg-slate-50"
      }`}
    >
      {label}
    </button>
  );

  return (
    <>
      <PageHeader
        title="Pengguna"
        subtitle="Kelola akun siswa dan guru: tambah, impor massal, atur kelas dan mapel ajar guru, ganti password, atau hapus akun"
        actions={
          <div className="flex flex-wrap gap-2">
            <button className={btnCls("ghost")} onClick={openImport}>
              Import CSV
            </button>
            <button className={btnCls()} onClick={openAdd}>
              + Tambah Pengguna
            </button>
          </div>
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

      <Card>
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <input
            className={inputCls + " max-w-xs"}
            placeholder="Cari nama, NIS, atau email…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          {filterBtn("semua", "Semua")}
          {filterBtn("student", "Siswa")}
          {isAdmin && filterBtn("teacher", "Guru")}
          <span className="ml-auto text-sm text-slate-400">
            {filtered.length} pengguna
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b border-slate-200 text-left text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="pb-3 font-semibold">Nama</th>
                <th className="pb-3 font-semibold">NIS / Email</th>
                <th className="pb-3 font-semibold">Peran</th>
                <th className="pb-3 font-semibold">Kelas / Kelas Ajar</th>
                <th className="pb-3 font-semibold">Mapel Ajar</th>
                <th className="pb-3 font-semibold">Ruang</th>
                <th className="pb-3 text-right font-semibold">Aksi</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((u) => (
                <tr
                  key={u.id}
                  className="border-b border-slate-100 transition last:border-0 hover:bg-slate-50/70"
                >
                  <td className="py-3 font-medium text-slate-800">
                    {u.full_name}
                  </td>
                  <td className="py-3 text-slate-600">
                    {u.role === "student" ? (
                      <span className="font-mono text-xs">{u.nis}</span>
                    ) : (
                      <span className="font-mono text-xs">{u.nis ?? "-"}</span>
                    )}
                  </td>
                  <td className="py-3">
                    <Badge tone={u.role === "teacher" ? "blue" : "slate"}>
                      {ROLE_LABEL[u.role]}
                    </Badge>
                  </td>
                  <td className="py-3 text-slate-600">
                    {u.role === "student"
                      ? (u.classes?.name ?? "-")
                      : namesOf(classes, teachClassMap[u.id])}
                  </td>
                  <td className="py-3 text-slate-600">
                    {u.role === "student"
                      ? "-"
                      : namesOf(subjects, teachSubjMap[u.id])}
                  </td>
                  <td className="py-3 text-slate-600">
                    {u.role === "student" ? (u.rooms?.name ?? "-") : "-"}
                  </td>
                  <td className="py-3 text-right">
                    <div className="flex justify-end gap-2">
                      <button
                        onClick={() => resetPassword(u)}
                        disabled={busy}
                        className="tap rounded-lg border border-brand/30 px-2.5 py-1 text-xs font-semibold text-brand hover:bg-brand/5"
                      >
                        Reset Password
                      </button>
                      <button
                        onClick={() => openEdit(u)}
                        className="tap rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                      >
                        Edit
                      </button>
                      <button
                        onClick={() => setDeleting(u)}
                        className="tap rounded-lg border border-red-200 px-2.5 py-1 text-xs font-semibold text-red-600 hover:bg-red-50"
                      >
                        Hapus
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {!loading && filtered.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-400">
                    Tidak ada pengguna yang cocok.
                  </td>
                </tr>
              )}
              {loading && (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-400">
                    Memuat…
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {/* ===== Modal Import CSV ===== */}
      {importing && (
        <ModalShell onClose={() => !importBusy && setImporting(false)}>
          <div className="overflow-hidden rounded-3xl bg-white shadow-2xl ring-1 ring-slate-900/5">
            <ModalHeader
              eyebrow="Impor Massal"
              title={`Import ${ROLE_LABEL[importRole]} dari CSV`}
              subtitle={`Akun ${importRole === "student" ? "siswa" : "guru"} dibuat sekaligus dari satu file.`}
              onClose={() => setImporting(false)}
              disabled={importBusy}
            />

            <div className="space-y-5 px-6 py-6">
              {isAdmin && (
                <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1">
                  {(["student", "teacher"] as Role[]).map((r) => (
                    <button
                      key={r}
                      type="button"
                      disabled={importBusy}
                      onClick={() => {
                        setImportRole(r);
                        setImportResult(null);
                      }}
                      className={`tap rounded-lg py-2 text-sm font-semibold transition ${
                        importRole === r
                          ? "bg-white text-brand shadow-sm"
                          : "text-slate-500 hover:text-slate-700"
                      }`}
                    >
                      {ROLE_LABEL[r]}
                    </button>
                  ))}
                </div>
              )}

              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                <p className="text-sm font-semibold text-slate-800">
                  Format kolom
                </p>
                {importRole === "student" ? (
                  <>
                    <p className="mt-1 font-mono text-xs text-slate-600">
                      nis, nama, kelas, password, ruang
                    </p>
                    <ul className="mt-3 space-y-1 text-xs text-slate-500">
                      <li>
                        •{" "}
                        <span className="font-semibold text-slate-700">
                          nis
                        </span>
                        : wajib, dipakai untuk login
                      </li>
                      <li>
                        •{" "}
                        <span className="font-semibold text-slate-700">
                          kelas
                        </span>
                        : wajib, dibuat otomatis jika belum ada
                      </li>
                      <li>
                        •{" "}
                        <span className="font-semibold text-slate-700">
                          password
                        </span>
                        : wajib, minimal 6 karakter
                      </li>
                      <li>
                        •{" "}
                        <span className="font-semibold text-slate-700">
                          ruang
                        </span>
                        : opsional, boleh dikosongkan
                      </li>
                    </ul>
                    <button
                      onClick={downloadStudentTemplate}
                      className="tap mt-4 inline-flex items-center gap-2 rounded-lg border border-brand/30 bg-white px-3 py-2 text-sm font-semibold text-brand hover:bg-brand/5"
                    >
                      ⬇ Download Template CSV Siswa
                    </button>
                  </>
                ) : (
                  <>
                    <p className="mt-1 font-mono text-xs text-slate-600">
                      nip, nama, password
                    </p>
                    <ul className="mt-3 space-y-1 text-xs text-slate-500">
                      <li>
                        •{" "}
                        <span className="font-semibold text-slate-700">
                          nip
                        </span>
                        : wajib, dipakai untuk login
                      </li>
                      <li>
                        •{" "}
                        <span className="font-semibold text-slate-700">
                          nama
                        </span>
                        : wajib, nama lengkap guru
                      </li>
                      <li>
                        •{" "}
                        <span className="font-semibold text-slate-700">
                          password
                        </span>
                        : wajib, minimal 6 karakter
                      </li>
                    </ul>
                    <p className="mt-3 text-xs text-slate-500">
                      Kelas dan mapel ajar guru diatur setelah impor, lewat Edit
                      pada setiap guru.
                    </p>
                    <button
                      onClick={downloadTeacherTemplate}
                      className="tap mt-4 inline-flex items-center gap-2 rounded-lg border border-brand/30 bg-white px-3 py-2 text-sm font-semibold text-brand hover:bg-brand/5"
                    >
                      ⬇ Download Template CSV Guru
                    </button>
                  </>
                )}
              </div>

              <div>
                <label className="mb-2 block text-xs font-semibold text-slate-500">
                  Pilih file CSV
                </label>
                <input
                  type="file"
                  accept=".csv"
                  disabled={importBusy}
                  onChange={(e) =>
                    e.target.files?.[0] && importCsv(e.target.files[0])
                  }
                  className="block w-full text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-brand file:px-4 file:py-2 file:text-white"
                />
                {importBusy && (
                  <p className="mt-3 text-sm text-slate-500">
                    Mengimpor, mohon tunggu…
                  </p>
                )}
              </div>

              {importResult && (
                <div
                  className={`anim-shake rounded-xl border px-4 py-3 text-sm ${
                    importResult.ok
                      ? "border-green-200 bg-green-50 text-green-800"
                      : "border-red-200 bg-red-50 text-red-700"
                  }`}
                >
                  <p className="font-semibold">{importResult.text}</p>
                  {importResult.errors.length > 0 && (
                    <ul className="mt-2 max-h-40 list-disc space-y-1 overflow-y-auto pl-5 text-xs">
                      {importResult.errors.map((e, i) => (
                        <li key={i}>{e}</li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2 border-t border-slate-100 bg-slate-50/70 px-6 py-4">
              <button
                className={btnCls("ghost")}
                onClick={() => setImporting(false)}
                disabled={importBusy}
              >
                Tutup
              </button>
            </div>
          </div>
        </ModalShell>
      )}

      {/* ===== Modal Tambah ===== */}
      {adding && (
        <ModalShell onClose={() => !busy && setAdding(false)}>
          <div className="overflow-hidden rounded-3xl bg-white shadow-2xl ring-1 ring-slate-900/5">
            <ModalHeader
              eyebrow="Pengguna Baru"
              title={`Tambah ${ROLE_LABEL[addForm.role]}`}
              subtitle={
                addForm.role === "student"
                  ? "Siswa login dengan NIS dan password."
                  : "Guru login dengan email dan password."
              }
              onClose={() => setAdding(false)}
              disabled={busy}
            />

            <div className="space-y-4 px-6 py-6">
              {isAdmin && (
                <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1">
                  {(["student", "teacher"] as Role[]).map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setAddForm({ ...addForm, role: r })}
                      className={`tap rounded-lg py-2 text-sm font-semibold transition ${
                        addForm.role === r
                          ? "bg-white text-brand shadow-sm"
                          : "text-slate-500 hover:text-slate-700"
                      }`}
                    >
                      {ROLE_LABEL[r]}
                    </button>
                  ))}
                </div>
              )}

              <Field label="Nama lengkap">
                <input
                  className={inputCls}
                  autoFocus
                  value={addForm.full_name}
                  onChange={(e) =>
                    setAddForm({ ...addForm, full_name: e.target.value })
                  }
                />
              </Field>

              {addForm.role === "student" ? (
                <div className="grid grid-cols-2 gap-3">
                  <Field label="NIS">
                    <input
                      className={inputCls}
                      placeholder="2024001"
                      value={addForm.nis}
                      onChange={(e) =>
                        setAddForm({ ...addForm, nis: e.target.value })
                      }
                    />
                  </Field>
                  <Field label="Kelas">
                    <select
                      className={inputCls}
                      value={addForm.class_name}
                      onChange={(e) =>
                        setAddForm({ ...addForm, class_name: e.target.value })
                      }
                    >
                      <option value="">
                        {classes.length ? "Pilih kelas" : "Belum ada kelas"}
                      </option>
                      {classes.map((c) => (
                        <option key={c.id} value={c.name}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <div className="col-span-2">
                    <Field label="Ruang (opsional)">
                      <select
                        className={inputCls}
                        value={addForm.room_name}
                        onChange={(e) =>
                          setAddForm({ ...addForm, room_name: e.target.value })
                        }
                      >
                        <option value="">Tanpa ruang</option>
                        {rooms.map((r) => (
                          <option key={r.id} value={r.name}>
                            {r.name}
                          </option>
                        ))}
                      </select>
                    </Field>
                  </div>
                </div>
              ) : (
                <>
                  <Field label="NIP">
                    <input
                      type="text"
                      inputMode="numeric"
                      className={inputCls}
                      placeholder="NIP guru"
                      value={addForm.nis}
                      onChange={(e) =>
                        setAddForm({ ...addForm, nis: e.target.value })
                      }
                    />
                  </Field>
                  <ChipPicker
                    label="Kelas yang diajar"
                    items={classes}
                    value={addForm.class_ids}
                    onChange={(v) => setAddForm({ ...addForm, class_ids: v })}
                    emptyText="Belum ada kelas. Tambahkan di menu Kelas & Ruang."
                  />
                  <ChipPicker
                    label="Mapel yang diajar"
                    items={subjects}
                    value={addForm.subject_ids}
                    onChange={(v) => setAddForm({ ...addForm, subject_ids: v })}
                    emptyText="Belum ada mapel. Tambahkan di menu Jadwal Ujian atau Bank Soal."
                  />
                </>
              )}

              <Field label="Password awal">
                <input
                  type="password"
                  autoComplete="new-password"
                  className={inputCls}
                  placeholder="Minimal 6 karakter"
                  value={addForm.password}
                  onChange={(e) =>
                    setAddForm({ ...addForm, password: e.target.value })
                  }
                />
              </Field>

              {addErr && (
                <div className="anim-shake rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                  {addErr}
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2 border-t border-slate-100 bg-slate-50/70 px-6 py-4">
              <button
                className={btnCls("ghost")}
                onClick={() => setAdding(false)}
                disabled={busy}
              >
                Batal
              </button>
              <button className={btnCls()} onClick={submitAdd} disabled={busy}>
                {busy ? "Menyimpan…" : `Simpan ${ROLE_LABEL[addForm.role]}`}
              </button>
            </div>
          </div>
        </ModalShell>
      )}

      {/* ===== Modal Edit ===== */}
      {editing && (
        <ModalShell onClose={() => !busy && setEditing(null)}>
          <div className="rounded-2xl bg-white p-6 shadow-2xl">
            <div className="mb-5 flex items-start justify-between">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  Edit {ROLE_LABEL[editing.role]}
                </h2>
                <p className="text-sm text-slate-500">
                  Kosongkan password jika tidak ingin mengubahnya.
                </p>
              </div>
              <button
                onClick={() => setEditing(null)}
                className="text-slate-400 hover:text-slate-700"
              >
                ✕
              </button>
            </div>

            <div className="space-y-3">
              <Field label="Nama lengkap">
                <input
                  className={inputCls}
                  value={editing.full_name}
                  onChange={(e) =>
                    setEditing({ ...editing, full_name: e.target.value })
                  }
                />
              </Field>

              {editing.role === "student" ? (
                <div className="grid grid-cols-2 gap-3">
                  <Field label="NIS">
                    <input
                      className={inputCls}
                      value={editing.nis}
                      onChange={(e) =>
                        setEditing({ ...editing, nis: e.target.value })
                      }
                    />
                  </Field>
                  <Field label="Kelas">
                    <select
                      className={inputCls}
                      value={editing.class_name}
                      onChange={(e) =>
                        setEditing({ ...editing, class_name: e.target.value })
                      }
                    >
                      <option value="">
                        {classes.length ? "Pilih kelas" : "Belum ada kelas"}
                      </option>
                      {classes.map((c) => (
                        <option key={c.id} value={c.name}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <div className="col-span-2">
                    <Field label="Ruang (kosongkan untuk melepas)">
                      <select
                        className={inputCls}
                        value={editing.room_name}
                        onChange={(e) =>
                          setEditing({ ...editing, room_name: e.target.value })
                        }
                      >
                        <option value="">Tanpa ruang</option>
                        {rooms.map((r) => (
                          <option key={r.id} value={r.name}>
                            {r.name}
                          </option>
                        ))}
                      </select>
                    </Field>
                  </div>
                </div>
              ) : (
                <>
                  <Field label="NIP">
                    <input
                      type="text"
                      inputMode="numeric"
                      className={inputCls}
                      value={editing.nis}
                      onChange={(e) =>
                        setEditing({ ...editing, nis: e.target.value })
                      }
                    />
                  </Field>
                  {isAdmin && (
                    <>
                      <ChipPicker
                        label="Kelas yang diajar"
                        items={classes}
                        value={editing.class_ids}
                        onChange={(v) =>
                          setEditing({ ...editing, class_ids: v })
                        }
                        emptyText="Belum ada kelas. Tambahkan di menu Kelas & Ruang."
                      />
                      <ChipPicker
                        label="Mapel yang diajar"
                        items={subjects}
                        value={editing.subject_ids}
                        onChange={(v) =>
                          setEditing({ ...editing, subject_ids: v })
                        }
                        emptyText="Belum ada mapel. Tambahkan di menu Jadwal Ujian atau Bank Soal."
                      />
                    </>
                  )}
                </>
              )}

              <Field label="Password baru">
                <input
                  type="password"
                  autoComplete="new-password"
                  className={inputCls}
                  placeholder="Biarkan kosong jika tidak diubah"
                  value={editing.password}
                  onChange={(e) =>
                    setEditing({ ...editing, password: e.target.value })
                  }
                />
              </Field>
            </div>

            {msg && !msg.ok && (
              <p className="mt-4 text-sm text-red-600">{msg.text}</p>
            )}

            <div className="mt-6 flex justify-end gap-2">
              <button
                className={btnCls("ghost")}
                onClick={() => setEditing(null)}
                disabled={busy}
              >
                Batal
              </button>
              <button className={btnCls()} onClick={save} disabled={busy}>
                {busy ? "Menyimpan…" : "Simpan Perubahan"}
              </button>
            </div>
          </div>
        </ModalShell>
      )}

      {resetResult && (
        <ModalShell size="md" onClose={() => setResetResult(null)}>
          <div className="p-6">
            <h2 className="text-lg font-bold text-slate-900">Password baru</h2>
            <p className="mt-1 text-sm text-slate-500">
              Berikan password ini kepada {resetResult.name}. Password hanya
              ditampilkan sekali.
            </p>
            <div className="mt-4 flex items-center justify-between gap-3 rounded-xl bg-slate-100 px-4 py-3">
              <span className="font-mono text-lg font-bold tracking-wider text-slate-900">
                {resetResult.password}
              </span>
              <button
                onClick={() =>
                  navigator.clipboard.writeText(resetResult.password)
                }
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Salin
              </button>
            </div>
            <div className="mt-6 flex justify-end">
              <button onClick={() => setResetResult(null)} className={btnCls()}>
                Tutup
              </button>
            </div>
          </div>
        </ModalShell>
      )}

      {/* ===== Modal Konfirmasi Hapus ===== */}
      {deleting && (
        <ModalShell size="md" onClose={() => !busy && setDeleting(null)}>
          <div className="rounded-2xl bg-white p-6 shadow-2xl">
            <h2 className="text-lg font-bold text-slate-900">Hapus akun?</h2>
            <p className="mt-2 text-sm text-slate-600">
              Akun <span className="font-semibold">{deleting.full_name}</span> (
              {deleting.role === "student"
                ? `NIS ${deleting.nis}`
                : deleting.email}
              ) akan dihapus permanen.
            </p>
            <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">
              {deleting.role === "student"
                ? "Riwayat ujian dan jawaban siswa ini juga ikut terhapus."
                : "Ujian yang dibuat guru ini tetap ada, tetapi tidak lagi tercatat atas namanya."}
            </p>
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
                onClick={remove}
                disabled={busy}
              >
                {busy ? "Menghapus…" : "Ya, Hapus"}
              </button>
            </div>
          </div>
        </ModalShell>
      )}
    </>
  );
}
