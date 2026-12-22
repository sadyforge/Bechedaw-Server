import type { NextFunction, Request, Response } from "express";
import { hasApprovedSellerAccess } from "../types/auth.js";
import type { MarketplaceRole } from "../types/auth.js";

export function requireRole(...roles: MarketplaceRole[]) {
  return (request: Request, response: Response, next: NextFunction): void => {
    if (!request.authUser || !roles.includes(request.authUser.role)) {
      response.status(403).json({ success: false, message: "You do not have permission for this action" });
      return;
    }

    next();
  };
}

export function requireApprovedSeller(request: Request, response: Response, next: NextFunction): void {
  if (!hasApprovedSellerAccess(request.authUser?.role, request.authUser?.sellerStatus)) {
    response.status(403).json({ success: false, message: "Approved seller access is required" });
    return;
  }

  next();
}

export function requireBuyerCapability(request: Request, response: Response, next: NextFunction): void {
  if (request.authUser?.role !== "user" && request.authUser?.role !== "seller") {
    response.status(403).json({ success: false, message: "Buyer access is required" });
    return;
  }

  next();
}

