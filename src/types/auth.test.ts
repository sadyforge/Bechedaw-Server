import assert from "node:assert/strict";
import test from "node:test";
import { effectiveMarketplaceRole, hasApprovedSellerAccess } from "./auth.js";

test("pending seller applications retain buyer authorization", () => {
  assert.equal(effectiveMarketplaceRole("seller", "pending"), "user");
  assert.equal(hasApprovedSellerAccess("seller", "pending"), false);
  assert.equal(hasApprovedSellerAccess("user", "pending"), false);
});

test("approved sellers receive seller authorization", () => {
  assert.equal(effectiveMarketplaceRole("seller", "approved"), "seller");
  assert.equal(hasApprovedSellerAccess("seller", "approved"), true);
});

test("admin and buyer roles remain unchanged", () => {
  assert.equal(effectiveMarketplaceRole("admin", "none"), "admin");
  assert.equal(effectiveMarketplaceRole("user", "none"), "user");
});
