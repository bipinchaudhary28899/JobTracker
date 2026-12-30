import "server-only";
import { withUser } from "@/db";
import { readLinkedin } from "@/lib/linkedin-store";

/** What the LinkedIn page and the phone app show. AI agents save it with the MCP tools. */
export const getLinkedin = (userId: string) => withUser(userId, readLinkedin);
