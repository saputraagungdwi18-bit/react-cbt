import { useCallback, useEffect, useState } from "react";
import { supabase } from "../lib/supabase";
import { Card, PageHeader, btnCls, inputCls } from "../components/ui";

type Item = { id: string; name: string };
type Kind = "class" | "room";
type Msg = { ok: boolean; text: string };
type EditState = { kind: Kind; id: string; name: string };
type DeleteState = { kind: Kind; item: Item; students: number; exams: number };

const LABEL: Record<Kind, string> = { class: "Kelas", room: "Ruang" };

const dupMsg = (m: string, what: string) =>
  /duplicate|unique/i.test(m) ? `${what} tersebut sudah ada.` : m;

export default function ClassesPage() {
  const [classes, setClasses] = useState<Item[]>([]);
  const [rooms, setRooms] = useState<Item[]>([]);
  const [classCount, setClassCount] = useState<Record<string, number>>({});
  const [roomCount, setRoomCount] = useState<Record<string, number>>({});
  const [newClass, setNewClass] = useState("");
  const [newRoom, setNewRoom] = useState("");
  const [msg, setMsg] = useState<Msg | null>(null);
  const [editing, setEditing] = useState<EditState | null>(null);
  const [editErr, setEditErr] = useState("");
  const [deleting, setDeleting] = useState<DeleteState | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const [c, r, p] = await Promise.all([
      supabase.from("classes").select("id,name").order("name"),
      supabase.from("rooms").select("id,name").order("name"),
      supabase
        .from("profiles")
        .select("class_id,room_id")
        .eq("role", "student"),
    ]);
    setClasses(c.data ?? []);
    setRooms(r.data ?? []);

    const cc: Record<string, number> = {};
    const rc: Record<string, number> = {};
    (p.data ?? []).forEach(
      (x: { class_id: string | null; room_id: string | null }) => {
        if (x.class_id) cc[x.class_id] = (cc[x.class_id] ?? 0) + 1;
        if (x.room_id) rc[x.room_id] = (rc[x.room_id] ?? 0) + 1;
      },
    );
    setClassCount(cc);
    setRoomCount(rc);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const addItem = async (kind: Kind, name: string, reset: () => void) => {
    if (!name.trim()) return;
    const { error } = await supabase
      .from(kind === "class" ? "classes" : "rooms")
      .insert({ name: name.trim() });
    if (error)
      return setMsg({ ok: false, text: dupMsg(error.message, LABEL[kind]) });
    reset();
    setMsg({ ok: true, text: `${LABEL[kind]} berhasil ditambahkan.` });
    load();
  };

  const openEdit = (kind: Kind, item: Item) => {
    setMsg(null);
    setEditErr("");
    setEditing({ kind, id: item.id, name: item.name });
  };

  const saveEdit = async () => {
    if (!editing) return;
    const name = editing.name.trim();
    if (!name) return setEditErr("Nama tidak boleh kosong.");
    setBusy(true);
    const { error } = await supabase
      .from(editing.kind === "class" ? "classes" : "rooms")
      .update({ name })
      .eq("id", editing.id);
    setBusy(false);
    if (error) return setEditErr(dupMsg(error.message, LABEL[editing.kind]));
    setEditing(null);
    setMsg({
      ok: true,
      text: `${LABEL[editing.kind]} diubah menjadi "${name}".`,
    });
    load();
  };

  // Cek dulu isi kelas/ruang sebelum menghapus
  const askDelete = async (kind: Kind, item: Item) => {
    setMsg(null);
    const col = kind === "class" ? "class_id" : "room_id";
    const [s, e] = await Promise.all([
      supabase
        .from("profiles")
        .select("*", { count: "exact", head: true })
        .eq(col, item.id),
      kind === "class"
        ? supabase
            .from("exams")
            .select("*", { count: "exact", head: true })
            .eq("class_id", item.id)
        : Promise.resolve({ count: 0 }),
    ]);
    setDeleting({ kind, item, students: s.count ?? 0, exams: e.count ?? 0 });
  };

  const blocked =
    !!deleting &&
    deleting.kind === "class" &&
    (deleting.students > 0 || deleting.exams > 0);

  const confirmDelete = async () => {
    if (!deleting || blocked) return;
    setBusy(true);
    const { error } = await supabase
      .from(deleting.kind === "class" ? "classes" : "rooms")
      .delete()
      .eq("id", deleting.item.id);
    setBusy(false);
    const name = deleting.item.name;
    const label = LABEL[deleting.kind];
    setDeleting(null);
    if (error)
      return setMsg({ ok: false, text: `Gagal menghapus: ${error.message}` });
    setMsg({ ok: true, text: `${label} "${name}" telah dihapus.` });
    load();
  };

  const rowBtns = (kind: Kind, item: Item) => (
    <div className="flex justify-end gap-2">
      <button
        onClick={() => openEdit(kind, item)}
        className="tap rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-50"
      >
        Edit
      </button>
      <button
        onClick={() => askDelete(kind, item)}
        className="tap rounded-lg border border-red-200 px-2.5 py-1 text-xs font-semibold text-red-600 hover:bg-red-50"
      >
        Hapus
      </button>
    </div>
  );

  return (
    <>
      <PageHeader
        title="Kelas & Ruang"
        subtitle="Kelola daftar kelas dan ruang ujian. Untuk menambah atau mengimpor siswa, gunakan menu Pengguna."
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

      <div className="grid gap-6 xl:grid-cols-3">
        <div className="space-y-6">
          <Card title="Tambah Kelas">
            <div className="flex gap-2">
              <input
                className={inputCls}
                placeholder="Contoh: X IPA 1"
                value={newClass}
                onChange={(e) => setNewClass(e.target.value)}
                onKeyDown={(e) =>
                  e.key === "Enter" &&
                  addItem("class", newClass, () => setNewClass(""))
                }
              />
              <button
                className={btnCls()}
                onClick={() =>
                  addItem("class", newClass, () => setNewClass(""))
                }
              >
                Simpan
              </button>
            </div>
          </Card>

          <Card title="Tambah Ruang">
            <p className="mb-3 text-xs text-slate-500">
              Ruang adalah lokasi tempat siswa mengerjakan ujian.
            </p>
            <div className="flex gap-2">
              <input
                className={inputCls}
                placeholder="Contoh: Lab Komputer 1"
                value={newRoom}
                onChange={(e) => setNewRoom(e.target.value)}
                onKeyDown={(e) =>
                  e.key === "Enter" &&
                  addItem("room", newRoom, () => setNewRoom(""))
                }
              />
              <button
                className={btnCls()}
                onClick={() => addItem("room", newRoom, () => setNewRoom(""))}
              >
                Simpan
              </button>
            </div>
          </Card>
        </div>

        <div className="grid gap-6 md:grid-cols-2 xl:col-span-2">
          <Card title={`Daftar Kelas (${classes.length})`}>
            <table className="w-full text-sm">
              <thead className="border-b border-slate-200 text-left text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="pb-2 font-semibold">Nama Kelas</th>
                  <th className="pb-2 text-right font-semibold">Siswa</th>
                  <th className="pb-2 text-right font-semibold">Aksi</th>
                </tr>
              </thead>
              <tbody>
                {classes.map((c) => (
                  <tr
                    key={c.id}
                    className="border-b border-slate-100 transition last:border-0 hover:bg-slate-50/70"
                  >
                    <td className="py-2.5 font-medium text-slate-800">
                      {c.name}
                    </td>
                    <td className="py-2.5 text-right text-slate-600">
                      {classCount[c.id] ?? 0}
                    </td>
                    <td className="py-2.5">{rowBtns("class", c)}</td>
                  </tr>
                ))}
                {classes.length === 0 && (
                  <tr>
                    <td colSpan={3} className="py-6 text-center text-slate-400">
                      Belum ada kelas.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </Card>

          <Card title={`Daftar Ruang (${rooms.length})`}>
            <table className="w-full text-sm">
              <thead className="border-b border-slate-200 text-left text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="pb-2 font-semibold">Nama Ruang</th>
                  <th className="pb-2 text-right font-semibold">Siswa</th>
                  <th className="pb-2 text-right font-semibold">Aksi</th>
                </tr>
              </thead>
              <tbody>
                {rooms.map((r) => (
                  <tr
                    key={r.id}
                    className="border-b border-slate-100 transition last:border-0 hover:bg-slate-50/70"
                  >
                    <td className="py-2.5 font-medium text-slate-800">
                      {r.name}
                    </td>
                    <td className="py-2.5 text-right text-slate-600">
                      {roomCount[r.id] ?? 0}
                    </td>
                    <td className="py-2.5">{rowBtns("room", r)}</td>
                  </tr>
                ))}
                {rooms.length === 0 && (
                  <tr>
                    <td colSpan={3} className="py-6 text-center text-slate-400">
                      Belum ada ruang.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </Card>
        </div>
      </div>

      {/* ===== Modal Edit ===== */}
      {editing && (
        <div
          className="anim-fade-in fixed inset-0 z-50 grid place-items-center bg-slate-900/50 p-4 backdrop-blur-sm"
          onClick={() => !busy && setEditing(null)}
        >
          <div
            className="anim-fade-up w-full max-w-md overflow-hidden rounded-3xl bg-white shadow-2xl ring-1 ring-slate-900/5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-gradient-to-br from-brand-dark via-brand to-indigo-500 px-6 pb-6 pt-5 text-white">
              <p className="text-xs font-semibold uppercase tracking-wider text-indigo-100">
                Ubah Data
              </p>
              <h2 className="mt-1 text-xl font-bold">
                Edit {LABEL[editing.kind]}
              </h2>
            </div>
            <div className="space-y-3 px-6 py-6">
              <label className="block text-xs font-semibold text-slate-500">
                Nama {LABEL[editing.kind].toLowerCase()}
              </label>
              <input
                className={inputCls}
                autoFocus
                value={editing.name}
                onChange={(e) =>
                  setEditing({ ...editing, name: e.target.value })
                }
                onKeyDown={(e) => e.key === "Enter" && saveEdit()}
              />
              {editErr && (
                <p className="anim-shake text-sm text-red-600">{editErr}</p>
              )}
            </div>
            <div className="flex justify-end gap-2 border-t border-slate-100 bg-slate-50/70 px-6 py-4">
              <button
                className={btnCls("ghost")}
                onClick={() => setEditing(null)}
                disabled={busy}
              >
                Batal
              </button>
              <button className={btnCls()} onClick={saveEdit} disabled={busy}>
                {busy ? "Menyimpan…" : "Simpan Perubahan"}
              </button>
            </div>
          </div>
        </div>
      )}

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
              {blocked
                ? `${LABEL[deleting.kind]} tidak bisa dihapus`
                : `Hapus ${LABEL[deleting.kind].toLowerCase()}?`}
            </h2>
            <p className="mt-2 text-sm text-slate-600">
              {LABEL[deleting.kind]}{" "}
              <span className="font-semibold">{deleting.item.name}</span>
            </p>

            {blocked ? (
              <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
                Kelas ini masih dipakai oleh {deleting.students} siswa dan{" "}
                {deleting.exams} jadwal ujian. Pindahkan siswa ke kelas lain dan
                hapus jadwal ujiannya terlebih dahulu.
              </p>
            ) : deleting.kind === "room" && deleting.students > 0 ? (
              <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">
                {deleting.students} siswa akan dilepas dari ruang ini (ruang
                mereka menjadi kosong).
              </p>
            ) : (
              <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">
                Tindakan ini tidak bisa dibatalkan.
              </p>
            )}

            <div className="mt-6 flex justify-end gap-2">
              <button
                className={btnCls("ghost")}
                onClick={() => setDeleting(null)}
                disabled={busy}
              >
                {blocked ? "Tutup" : "Batal"}
              </button>
              {!blocked && (
                <button
                  className={btnCls("danger")}
                  onClick={confirmDelete}
                  disabled={busy}
                >
                  {busy ? "Menghapus…" : "Ya, Hapus"}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
