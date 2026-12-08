/** URL pública del logo de una empresa (bucket público `logos`, migración 0017). */
export function urlLogo(path: string | null | undefined): string | null {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!path || !base) return null;
  return `${base.replace(/\/$/, '')}/storage/v1/object/public/logos/${path.split('/').map(encodeURIComponent).join('/')}`;
}
