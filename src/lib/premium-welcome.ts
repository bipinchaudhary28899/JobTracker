/** True until the Premium celebration has been shown for the latest time this account was given Premium. */
export function premiumWelcomeDue(u: { plan: string; planUpdatedAt: Date | null; premiumWelcomedAt: Date | null }) {
  if (u.plan !== "premium" || !u.planUpdatedAt) return false;
  return !u.premiumWelcomedAt || u.premiumWelcomedAt < u.planUpdatedAt;
}
