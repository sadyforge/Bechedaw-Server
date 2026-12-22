import assert from "node:assert/strict";
import test from "node:test";
import type { NextFunction, Request, Response } from "express";
import { requireApprovedSeller, requireBuyerCapability, requireRole } from "./require-role.js";
import { effectiveMarketplaceRole } from "../types/auth.js";

function runMiddleware(
  middleware: (request: Request, response: Response, next: NextFunction) => void,
  role?: "admin" | "user" | "seller",
  sellerStatus: "none" | "pending" | "approved" | "rejected" = "none"
) {
  let statusCode = 200;
  let continued = false;
  const request = role ? { authUser: { id: "test-user", role, sellerStatus, isBanned: false } } : {};
  const response = {
    status(code: number) {
      statusCode = code;
      return this;
    },
    json() {
      return this;
    }
  };
  middleware(request as unknown as Request, response as unknown as Response, (() => { continued = true; }) as NextFunction);
  return { statusCode, continued };
}

test("pending applicants keep Buyer APIs and are denied Seller-only APIs", () => {
  const role = effectiveMarketplaceRole("seller", "pending");
  assert.equal(runMiddleware(requireBuyerCapability, role, "pending").continued, true);
  assert.equal(runMiddleware(requireApprovedSeller, role, "pending").statusCode, 403);
  assert.equal(runMiddleware(requireRole("seller"), role, "pending").statusCode, 403);
});

test("approved sellers and admins receive only their configured role access", () => {
  assert.equal(runMiddleware(requireBuyerCapability, "seller", "approved").continued, true);
  assert.equal(runMiddleware(requireApprovedSeller, "seller", "approved").continued, true);
  assert.equal(runMiddleware(requireRole("admin"), "admin").continued, true);
  assert.equal(runMiddleware(requireRole("admin"), "user").statusCode, 403);
  assert.equal(runMiddleware(requireRole("admin")).statusCode, 403);
});
