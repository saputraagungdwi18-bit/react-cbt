import { PageHeader, Card } from "../components/ui";

// Halaman Pengawasan: sama dengan layar mobile guru (belum ada data pengawasan)
export default function PengawasanPage() {
  return (
    <>
      <PageHeader
        title="Pengawasan"
        subtitle="Daftar hadir dan tanda tangan pengawas ujian."
      />
      <Card title="Belum ada pengawasan">
        <div className="flex flex-col items-center py-10 text-center">
          <div className="mb-4 grid h-16 w-16 place-items-center rounded-full bg-indigo-50 text-indigo-600">
            <svg
              width="30"
              height="30"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
              <circle cx="9" cy="7" r="4" />
              <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
              <path d="M16 3.13a4 4 0 0 1 0 7.75" />
            </svg>
          </div>
          <p className="text-sm text-slate-500">
            Daftar hadir dan tanda tangan pengawas akan tampil di sini.
          </p>
        </div>
      </Card>
    </>
  );
}
