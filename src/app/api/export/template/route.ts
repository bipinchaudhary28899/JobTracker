import { csvResponse, templateCsv } from "@/lib/exports";

/** Import template: the export columns plus two example rows. */
export async function GET() {
  return csvResponse(templateCsv(), "jobtracker-import-template.csv");
}
