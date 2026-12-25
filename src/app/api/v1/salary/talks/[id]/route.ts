import { removeFrom, saveTalkFrom } from "@/lib/salary-api";
import { deleteTalk } from "@/lib/salary-server";

type Ctx = { params: Promise<{ id: string }> };

/** Replaces the step (same fields as POST /salary/talks; a field left out is cleared). */
export const PATCH = async (req: Request, { params }: Ctx) => saveTalkFrom(req, (await params).id);
export const DELETE = async (req: Request, { params }: Ctx) => removeFrom(req, (await params).id, deleteTalk);
