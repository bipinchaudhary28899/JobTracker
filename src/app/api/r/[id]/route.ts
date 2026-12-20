import { NextResponse } from "next/server";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { submitReferOffer } from "@/lib/referrals";

/** Public: someone offers to refer, from a "Refer me" page. `{ name, company?, contact?, jobKey?, message? }` */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!(await rateLimit("refer-offer", await clientIp(), 10, 60 * 60)))
    return NextResponse.json({ error: "Too many offers from here. Try again later." }, { status: 429 });
  let b: Record<string, unknown> = {};
  try { b = await req.json(); } catch { /* empty */ }
  const s = (k: string, max: number) => (typeof b[k] === "string" ? (b[k] as string).slice(0, max) : undefined);
  const name = s("name", 120)?.trim();
  if (!name) return NextResponse.json({ error: "Please add your name." }, { status: 422 });
  const ok = await submitReferOffer(id, { name, company: s("company", 200), contact: s("contact", 320), jobKey: s("jobKey", 100), message: s("message", 1000) });
  return ok ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "This page is no longer taking offers." }, { status: 404 });
}
