import { saveTalkFrom } from "@/lib/salary-api";

/** Adds a step: `{ applicationId, kind, day, ctc?, fixed?, joining?, note?, markOffer? }`. */
export const POST = (req: Request) => saveTalkFrom(req, null);
