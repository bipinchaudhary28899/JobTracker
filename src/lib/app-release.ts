import "server-only";
import { cacheLife } from "next/cache";
import { ANDROID_APK_URL } from "@/lib/app-links";

/**
 * The newest Android app version ("1.7.0"), read from where the download link points: GitHub redirects
 * ".../releases/latest/download/jobtracker.apk" to ".../releases/download/v1.7.0/jobtracker.apk".
 * Kept for five to ten minutes, so a new release is announced soon and phones asking never reach GitHub. null when GitHub doesn't answer.
 */
export async function latestAndroidVersion(): Promise<string | null> {
  "use cache";
  const target = await fetch(ANDROID_APK_URL, { method: "HEAD", redirect: "manual", signal: AbortSignal.timeout(8000) })
    .then((r) => r.headers.get("location"))
    .catch(() => null);
  const version = target?.match(/\/download\/v(\d+(?:\.\d+)+)\//)?.[1] ?? null;
  if (version) cacheLife({ stale: 300, revalidate: 300, expire: 600 });
  else cacheLife("minutes"); // Ask again soon.
  return version;
}
