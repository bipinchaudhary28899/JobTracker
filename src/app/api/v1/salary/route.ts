import { authed, json } from "@/lib/api";
import { getSalary } from "@/lib/salary-server";

/** Everything on the Salary page: `{ today, current, expected, talks, apps, benchmarks }`. Change current and expected with PATCH /profile. */
export async function GET(req: Request) {
  return authed(req, async (userId) => json(await getSalary(userId)));
}
