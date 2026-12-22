import assert from "node:assert/strict";
import test from "node:test";
import type { NextFunction, Request, Response } from "express";
import { OrderModel } from "./order.model.js";
import { getOrderForBuyer, getOrderForSeller } from "./order.service.js";
import { ApiError } from "../../utils/api-error.js";
import { requireApprovedSeller, requireBuyerCapability } from "../../middlewares/require-role.js";

const originalFindOne = OrderModel.findOne;

type FindOneStub = (filter: Record<string, unknown>) => { lean: () => Promise<unknown> };

function stubFindOne(implementation: FindOneStub) {
  OrderModel.findOne = implementation as never;
}

function restoreFindOne() {
  OrderModel.findOne = originalFindOne;
}

function leanQuery(result: unknown) {
  return { lean: async () => result };
}

function runMiddleware(
  middleware: (request: Request, response: Response, next: NextFunction) => void,
  authUser?: { id: string; role: "admin" | "user" | "seller"; sellerStatus?: string }
) {
  let statusCode = 200;
  let continued = false;
  const request = authUser ? { authUser } : {};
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

test("seller can view details of their own sold order", async () => {
  const order = { _id: "order-1", sellerId: "seller-1", buyerId: "buyer-1", orderNumber: "BC-1" };
  let capturedFilter: Record<string, unknown> | undefined;
  stubFindOne((filter) => {
    capturedFilter = filter;
    return leanQuery(order);
  });
  try {
    const result = await getOrderForSeller("seller-1", "order-1");
    assert.equal(result, order);
    assert.deepEqual(capturedFilter, { _id: "order-1", sellerId: "seller-1" });
  } finally {
    restoreFindOne();
  }
});

test("seller cannot view another seller's order", async () => {
  stubFindOne(() => leanQuery(null));
  try {
    await assert.rejects(
      () => getOrderForSeller("seller-1", "order-of-seller-2"),
      (error: unknown) => error instanceof ApiError && error.statusCode === 404
    );
  } finally {
    restoreFindOne();
  }
});

test("buyer role cannot access seller order details endpoint", () => {
  const buyer = runMiddleware(requireApprovedSeller, { id: "buyer-1", role: "user", sellerStatus: "none" });
  assert.equal(buyer.continued, false);
  assert.equal(buyer.statusCode, 403);
});

test("pending seller cannot access seller order details endpoint", () => {
  const pending = runMiddleware(requireApprovedSeller, { id: "seller-2", role: "seller", sellerStatus: "pending" });
  assert.equal(pending.continued, false);
  assert.equal(pending.statusCode, 403);

  const rejected = runMiddleware(requireApprovedSeller, { id: "seller-3", role: "seller", sellerStatus: "rejected" });
  assert.equal(rejected.statusCode, 403);
});

test("approved seller passes seller order details guard", () => {
  const result = runMiddleware(requireApprovedSeller, { id: "seller-1", role: "seller", sellerStatus: "approved" });
  assert.equal(result.continued, true);
});

test("buyer order details endpoint still scopes by buyerId", async () => {
  const order = { _id: "order-9", buyerId: "buyer-1", sellerId: "seller-1" };
  let capturedFilter: Record<string, unknown> | undefined;
  stubFindOne((filter) => {
    capturedFilter = filter;
    return leanQuery(order);
  });
  try {
    const result = await getOrderForBuyer("buyer-1", "order-9");
    assert.equal(result, order);
    assert.deepEqual(capturedFilter, { _id: "order-9", buyerId: "buyer-1" });
  } finally {
    restoreFindOne();
  }
});

test("buyer order details still return 404 for orders they do not own", async () => {
  stubFindOne(() => leanQuery(null));
  try {
    await assert.rejects(
      () => getOrderForBuyer("buyer-1", "order-of-buyer-2"),
      (error: unknown) => error instanceof ApiError && error.statusCode === 404
    );
  } finally {
    restoreFindOne();
  }
});

test("buyer capability middleware still allows buyers and approved sellers", () => {
  assert.equal(runMiddleware(requireBuyerCapability, { id: "buyer-1", role: "user" }).continued, true);
  assert.equal(runMiddleware(requireBuyerCapability, { id: "seller-1", role: "seller", sellerStatus: "approved" }).continued, true);
  assert.equal(runMiddleware(requireBuyerCapability, { id: "admin-1", role: "admin" }).statusCode, 403);
});
