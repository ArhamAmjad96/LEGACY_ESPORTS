import { supabaseConfig } from "./supabase-config";

/** Public address of a file in the `media` bucket, or null when unset. */
export function mediaUrl(path: string | null | undefined) {
  const config = supabaseConfig();
  if (!path || !config) return null;
  return (
    config.url.replace(/\/+$/, "") +
    "/storage/v1/object/public/media/" +
    path.split("/").map(encodeURIComponent).join("/")
  );
}
