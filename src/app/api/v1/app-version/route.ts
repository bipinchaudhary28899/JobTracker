import { json } from "@/lib/api";
import { ANDROID_APK_URL } from "@/lib/app-links";
import { latestAndroidVersion } from "@/lib/app-release";

// The newest Android app and where to download it, so the app can say when it's out of date.
// Public, and the same for everyone. null when the version isn't known right now.
export async function GET() {
  const version = await latestAndroidVersion();
  return json({ android: version ? { version, url: ANDROID_APK_URL } : null });
}
