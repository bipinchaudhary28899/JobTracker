import { removeFrom, saveBenchmarkFrom } from "@/lib/salary-api";
import { deleteBenchmark } from "@/lib/salary-server";

type Ctx = { params: Promise<{ id: string }> };

/** Replaces the benchmark (same fields as POST /salary/benchmarks; a field left out is cleared). */
export const PATCH = async (req: Request, { params }: Ctx) => saveBenchmarkFrom(req, (await params).id);
export const DELETE = async (req: Request, { params }: Ctx) => removeFrom(req, (await params).id, deleteBenchmark);
