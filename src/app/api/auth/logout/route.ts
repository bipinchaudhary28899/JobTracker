import { cookies } from "next/headers";
import { connection, NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE } from "@/lib/auth/session";

// Clears the session and returns to /login (used when an account no longer exists).
export async function GET(req: NextRequest) {
  await connection();
  (await cookies()).delete(SESSION_COOKIE);
  return NextResponse.redirect(new URL("/login", req.url));
}
