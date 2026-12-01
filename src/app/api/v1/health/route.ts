import { json } from "@/lib/api";

// Lets the mobile app confirm a server address points at JobTracker before saving it.
export function GET() {
  return json({ ok: true, app: "jobtracker", api: 1 });
}
