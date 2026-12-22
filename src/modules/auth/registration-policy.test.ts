import assert from "node:assert/strict";
import test from "node:test";
import { registrationSchema, resolveRegistrationAccess } from "./registration-policy.js";

test("buy registration maps to a buyer account", () => {
  assert.deepEqual(resolveRegistrationAccess("buy"), { role: "user", sellerStatus: "none" });
});

test("sell registration maps to a pending seller account", () => {
  assert.deepEqual(resolveRegistrationAccess("sell"), { role: "seller", sellerStatus: "pending" });
});

test("registration schema strips client-controlled role and status fields", () => {
  const parsed = registrationSchema.parse({
    name: "Marketplace Seller",
    email: "seller@example.com",
    password: "Password1",
    registrationIntent: "sell",
    businessName: "Seller Shop",
    businessDescription: "We sell useful second-hand goods.",
    role: "admin",
    sellerStatus: "approved"
  });

  assert.equal(parsed.registrationIntent, "sell");
  assert.equal((parsed as Record<string, unknown>).role, undefined);
  assert.equal((parsed as Record<string, unknown>).sellerStatus, undefined);
});
