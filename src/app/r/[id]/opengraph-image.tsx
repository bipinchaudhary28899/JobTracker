import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { connection } from "next/server";
import { readReferPage } from "@/lib/referrals";

// The banner for a "Refer me" link (1200×630): what LinkedIn, X and WhatsApp show as the link's
// preview, and the image to post on its own. Brand dark, like the share card.
export const alt = "Looking for referrals: add your details and I'll reach out with the job ID";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function Image({ params }: { params: Promise<{ id: string }> }) {
  await connection();
  const p = await readReferPage((await params).id);
  const [bold, medium] = await Promise.all([
    readFile(join(process.cwd(), "assets/fonts/InterTight_700Bold.ttf")),
    readFile(join(process.cwd(), "assets/fonts/InterTight_500Medium.ttf")),
  ]);
  const fonts = [
    { name: "Inter Tight", data: bold, weight: 700 as const, style: "normal" as const },
    { name: "Inter Tight", data: medium, weight: 500 as const, style: "normal" as const },
  ];
  const mark = (
    <svg width="46" height="40" viewBox="0 0 75 65">
      <g transform="translate(-13 -19)">
        <path d="M24 28H78" fill="none" stroke="#ffffff" strokeWidth="12" />
        <path d="M56 28V58A17 17 0 0 1 22 58" fill="none" stroke="#ffffff" strokeWidth="12" />
        <circle cx="77" cy="73" r="8" fill="#2bff88" />
      </g>
    </svg>
  );
  if (!p) {
    return new ImageResponse(
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", gap: 20, background: "#0a0a0a", color: "#eee", fontFamily: "Inter Tight", fontSize: 44, fontWeight: 700 }}>{mark} JobTracker</div>,
      { ...size, fonts },
    );
  }

  // Companies with the most open applications first, then the rest of the target list.
  const counts = new Map<string, number>();
  for (const j of p.jobs) counts.set(j.company, (counts.get(j.company) ?? 0) + 1);
  const ranked = [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([c]) => c);
  const all = p.featured?.length ? p.featured : [...new Set([...ranked, ...(p.companies ?? [])])];
  const shown = all.filter((c) => c.length <= 22).slice(0, 14);
  const total = new Set([...(p.featured ?? []), ...(p.companies ?? []), ...ranked]).size;
  const more = Math.max(0, total - shown.length);
  const raw = (p.headline || p.intro.split(/(?<=\.)\s/)[0] || "").trim();
  const headline = raw.length <= 80 ? raw : `${raw.slice(0, 80).replace(/\s+\S*$/, "")}…`;

  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", padding: "50px 60px", background: "linear-gradient(150deg, #141518 0%, #0a0a0a 55%, #0b1d13 100%)", color: "#eeeeee", fontFamily: "Inter Tight" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
          {mark}
          <div style={{ fontSize: 26, fontWeight: 700 }}>JobTracker</div>
          <div style={{ marginLeft: "auto", display: "flex", padding: "8px 20px", borderRadius: 999, background: "rgba(43,255,136,0.14)", color: "#2bff88", fontSize: 24, fontWeight: 700 }}>Open to referrals</div>
        </div>

        <div style={{ display: "flex", marginTop: 34, fontSize: 64, fontWeight: 700, letterSpacing: -1.5, lineHeight: 1.05 }}>Can you refer me?</div>
        <div style={{ display: "flex", marginTop: 14, fontSize: 34, fontWeight: 700 }}>{p.name}</div>
        <div style={{ display: "flex", marginTop: 6, fontSize: 24, fontWeight: 500, color: "#a1a1aa" }}>{headline}</div>

        <div style={{ display: "flex", flexWrap: "wrap", gap: 10, marginTop: 30 }}>
          {shown.map((c) => (
            <div key={c} style={{ display: "flex", padding: "8px 16px", borderRadius: 12, background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.10)", fontSize: 21, fontWeight: 500, color: "#e4e4e7" }}>{c}</div>
          ))}
          {more > 0 ? <div style={{ display: "flex", padding: "8px 16px", borderRadius: 12, fontSize: 21, fontWeight: 500, color: "#2bff88" }}>+{more} more</div> : null}
        </div>

        <div style={{ display: "flex", flex: 1 }} />
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", paddingTop: 20, borderTop: "1px solid rgba(255,255,255,0.08)" }}>
          <div style={{ display: "flex", fontSize: 25, fontWeight: 500, color: "#d4d4d8", maxWidth: 820 }}>Work at one of these? Add your details at the link, and I&apos;ll reach out with the job ID.</div>
          <div style={{ display: "flex", padding: "10px 22px", borderRadius: 999, background: "#2bff88", color: "#0a0a0a", fontSize: 24, fontWeight: 700 }}>I can refer →</div>
        </div>
      </div>
    ),
    { ...size, fonts },
  );
}
