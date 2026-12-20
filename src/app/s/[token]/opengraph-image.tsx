import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { connection } from "next/server";
import { BADGE_PLATE, type BadgeShape, badgeInk, badgeSvg, type Tier } from "@/lib/badge-svg";
import { readShare } from "@/lib/share";
import { momentMeta, momentRole, periodLabel, shareTitle, statLabel, statParts } from "@/lib/share-types";

// The preview image LinkedIn, X and WhatsApp show for a shared card (1200×630), in brand dark.
export const alt = "Job search highlights tracked with JobTracker";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function Image({ params }: { params: Promise<{ token: string }> }) {
  await connection(); // per request: a turned-off link shows the plain JobTracker image
  const s = await readShare((await params).token);
  const [bold, medium] = await Promise.all([
    readFile(join(process.cwd(), "assets/fonts/InterTight_700Bold.ttf")),
    readFile(join(process.cwd(), "assets/fonts/InterTight_500Medium.ttf")),
  ]);
  const fonts = [
    { name: "Inter Tight", data: bold, weight: 700 as const, style: "normal" as const },
    { name: "Inter Tight", data: medium, weight: 500 as const, style: "normal" as const },
  ];

  const mark = (
    <svg width="54" height="47" viewBox="0 0 75 65">
      <g transform="translate(-13 -19)">
        <path d="M24 28H78" fill="none" stroke="#ffffff" strokeWidth="12" />
        <path d="M56 28V58A17 17 0 0 1 22 58" fill="none" stroke="#ffffff" strokeWidth="12" />
        <circle cx="77" cy="73" r="8" fill="#2bff88" />
      </g>
    </svg>
  );

  if (!s) {
    return new ImageResponse(
      (
        <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", gap: 24, background: "#0a0a0a", color: "#eeeeee", fontFamily: "Inter Tight", fontSize: 44, fontWeight: 700 }}>
          {mark} JobTracker
        </div>
      ),
      { ...size, fonts },
    );
  }

  const pill = s.moment ? momentMeta(s.moment.kind).pill : null;
  const role = momentRole(s);
  const title = shareTitle(s);
  const stats = s.stats.slice(0, 4);
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", padding: "56px 64px", background: "linear-gradient(150deg, #141518 0%, #0a0a0a 55%, #0b1d13 100%)", color: "#eeeeee", fontFamily: "Inter Tight" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
          {mark}
          <div style={{ fontSize: 30, fontWeight: 700 }}>JobTracker</div>
          {pill ? (
            <div style={{ marginLeft: "auto", display: "flex", padding: "8px 20px", borderRadius: 999, background: "rgba(43,255,136,0.14)", color: "#2bff88", fontSize: 24, fontWeight: 700 }}>{pill}</div>
          ) : null}
        </div>

        <div style={{ display: "flex", marginTop: 40, fontSize: title.length > 44 ? 50 : 58, fontWeight: 700, lineHeight: 1.08, letterSpacing: -1.5, maxWidth: 1060 }}>{title}</div>
        {role ? <div style={{ display: "flex", marginTop: 10, fontSize: 30, fontWeight: 700, color: "#2bff88" }}>{role.slice(0, 70)}</div> : null}
        {s.name || s.headline ? (
          <div style={{ display: "flex", marginTop: 14, fontSize: 28, fontWeight: 500, color: "#a1a1aa" }}>{[s.name, s.headline].filter(Boolean).join(" · ").slice(0, 90)}</div>
        ) : null}

        <div style={{ display: "flex", flex: 1, alignItems: "flex-end", gap: 18 }}>
          <div style={{ display: "flex", flex: 1, alignItems: "stretch", gap: 18 }}>
          {stats.map((x) => (
            <div key={x.key} style={{ display: "flex", flexDirection: "column", flex: 1, padding: "20px 24px", borderRadius: 20, background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.08)" }}>
              <div style={{ display: "flex", alignItems: "baseline", fontSize: 54, fontWeight: 700, color: x.key === "offers" && x.value > 0 ? "#2bff88" : "#ffffff" }}>
                {statParts(x.key, x.value).num}
                {statParts(x.key, x.value).unit ? <span style={{ fontSize: 26, fontWeight: 500, color: "#a1a1aa", marginLeft: 6 }}>{statParts(x.key, x.value).unit}</span> : null}
              </div>
              <div style={{ fontSize: 22, fontWeight: 500, color: "#a1a1aa", marginTop: 4 }}>{statLabel(x.key, x.value)}</div>
            </div>
          ))}
          </div>
          {s.badges.length ? (
            <div style={{ display: "flex", gap: 10, marginLeft: stats.length ? 8 : 0 }}>
              {s.badges.slice(0, stats.length >= 4 ? 2 : 4).map((b) => {
                // The real 3D badge (same drawing as the app), with its number drawn on the plate.
                const W = 104;
                const H = W * 1.12;
                const svg = badgeSvg({ tier: b.tier as Tier, shape: b.shape as BadgeShape, icon: b.icon, label: b.label, earned: true });
                return (
                  <div key={b.title} style={{ display: "flex", flexDirection: "column", alignItems: "center", width: W + 8 }}>
                    <div style={{ display: "flex", position: "relative", width: W, height: H }}>
                      <img src={`data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`} width={W} height={H} alt="" />
                      <div style={{
                        position: "absolute", display: "flex", alignItems: "center", justifyContent: "center",
                        left: W * BADGE_PLATE.left, top: H * BADGE_PLATE.top, width: W * BADGE_PLATE.width, height: H * BADGE_PLATE.height,
                        fontSize: b.label.length > 4 ? 11 : 13, fontWeight: 700, color: badgeInk(b.tier as Tier),
                      }}>{b.label}</div>
                    </div>
                    <div style={{ display: "flex", marginTop: 4, fontSize: 16, color: "#d4d4d8", textAlign: "center" }}>{b.title.slice(0, 22)}</div>
                  </div>
                );
              })}
            </div>
          ) : null}
        </div>

        <div style={{ display: "flex", justifyContent: "space-between", marginTop: 32, paddingTop: 20, borderTop: "1px solid rgba(255,255,255,0.08)", fontSize: 22, color: "#8b8b93" }}>
          <div style={{ display: "flex" }}>{periodLabel(s)}</div>
          <div style={{ display: "flex" }}>Manifest Your Next Job. · <span style={{ color: "#2bff88", marginLeft: 6 }}>JobTracker</span></div>
        </div>
      </div>
    ),
    { ...size, fonts },
  );
}
