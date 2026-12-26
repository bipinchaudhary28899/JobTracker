import { watchRequests } from "@/lib/account-guard";

// Runs before the page becomes interactive, so no save can go out without its account (see account-guard.ts).
window.fetch = watchRequests(window.fetch.bind(window), window.location.origin);
