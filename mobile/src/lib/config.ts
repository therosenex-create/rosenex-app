// Public values only. Row-level security protects the data.
// A missing value must fail closed. Do not fall back to a production project.
function required(name: string, value: string | undefined): string {
  const trimmed = value?.trim() ?? '';
  if (!trimmed) throw new Error(`${name} is not set. Add the public staging values before starting Rosenex Crew.`);
  return trimmed;
}

export const SUPABASE_URL = required('EXPO_PUBLIC_SUPABASE_URL', process.env.EXPO_PUBLIC_SUPABASE_URL);
export const SUPABASE_KEY = required(
  'EXPO_PUBLIC_SUPABASE_KEY',
  process.env.EXPO_PUBLIC_SUPABASE_KEY || process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
);
export const SITE_URL = (process.env.EXPO_PUBLIC_SITE_URL ?? '').trim().replace(/\/$/, '');
