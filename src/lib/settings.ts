import { supabase } from "./supabase";

export type TeacherMenuSettings = {
  menu_kelas_ruang_guru: boolean;
  menu_pengguna_guru: boolean;
  menu_jadwal_guru: boolean;
  menu_monitor_guru: boolean;
  menu_pengawasan_guru: boolean;
  menu_bank_soal_guru: boolean;
};

export const DEFAULT_SETTINGS: TeacherMenuSettings = {
  menu_kelas_ruang_guru: true,
  menu_pengguna_guru: true,
  menu_jadwal_guru: true,
  menu_monitor_guru: true,
  menu_pengawasan_guru: true,
  menu_bank_soal_guru: true,
};

// Membaca saklar menu guru. Jika gagal, pakai nilai aman: menu tetap ditampilkan.
export async function loadTeacherMenuSettings(): Promise<TeacherMenuSettings> {
  const { data, error } = await supabase
    .from("system_settings")
    .select("key,value")
    .in("key", Object.keys(DEFAULT_SETTINGS));
  if (error || !data) return DEFAULT_SETTINGS;

  const out = { ...DEFAULT_SETTINGS };
  data.forEach((row: { key: keyof TeacherMenuSettings; value: unknown }) => {
    if (row.key in out) out[row.key] = row.value === true;
  });
  return out;
}

export async function saveTeacherMenuSetting(
  key: keyof TeacherMenuSettings,
  value: boolean,
) {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return supabase
    .from("system_settings")
    .update({
      value,
      updated_at: new Date().toISOString(),
      updated_by: user?.id ?? null,
    })
    .eq("key", key);
}

// ===== Warna dashboard mobile =====
export type ThemeRole = "guru" | "siswa" | "login";
export type ThemeOverride = { primary?: string; bg?: string };

export async function loadThemeSettings(
  role: ThemeRole,
): Promise<ThemeOverride> {
  const { data, error } = await supabase
    .from("system_settings")
    .select("value")
    .eq("key", `theme_${role}`)
    .maybeSingle();
  if (error || !data) return {};
  return (data.value ?? {}) as ThemeOverride;
}

export async function saveThemeSettings(role: ThemeRole, value: ThemeOverride) {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return supabase
    .from("system_settings")
    .update({
      value,
      updated_at: new Date().toISOString(),
      updated_by: user?.id ?? null,
    })
    .eq("key", `theme_${role}`);
}
