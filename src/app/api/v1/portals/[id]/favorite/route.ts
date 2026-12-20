import { authed, fromAction } from "@/lib/api";
import { togglePortalFavorite } from "@/lib/actions";

/** Toggles the portal's favourite star. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return authed(req, async () => fromAction(await togglePortalFavorite(id)));
}
