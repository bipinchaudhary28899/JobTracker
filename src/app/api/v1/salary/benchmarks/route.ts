import { saveBenchmarkFrom } from "@/lib/salary-api";

/** Adds a benchmark: `{ role, company?, location?, experience?, low?, typical?, high?, source, sourceUrl?, checkedOn }`. */
export const POST = (req: Request) => saveBenchmarkFrom(req, null);
