// Run with: npm test
import assert from "node:assert/strict";
import { test } from "node:test";
import { premiumWelcomeDue } from "../src/lib/premium-welcome";

const at = (day: number) => new Date(Date.UTC(2026, 11, day));

test("the Premium celebration is due once per time Premium is given", () => {
  assert.equal(premiumWelcomeDue({ plan: "premium", planUpdatedAt: at(10), premiumWelcomedAt: null }), true);
  assert.equal(premiumWelcomeDue({ plan: "premium", planUpdatedAt: at(10), premiumWelcomedAt: at(11) }), false);
  assert.equal(premiumWelcomeDue({ plan: "premium", planUpdatedAt: at(20), premiumWelcomedAt: at(11) }), true, "given again later");
});

test("free accounts never see it, even after losing Premium", () => {
  assert.equal(premiumWelcomeDue({ plan: "free", planUpdatedAt: null, premiumWelcomedAt: null }), false);
  assert.equal(premiumWelcomeDue({ plan: "free", planUpdatedAt: at(20), premiumWelcomedAt: at(11) }), false);
});
