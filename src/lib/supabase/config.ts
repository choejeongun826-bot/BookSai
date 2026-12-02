export const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
export const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
export const configured = Boolean(supabaseUrl && supabaseKey);
export function connection() {
  if (!supabaseUrl || !supabaseKey) throw new Error("책사이 데이터베이스 연결 설정이 필요합니다.");
  return { url: supabaseUrl, key: supabaseKey };
}
