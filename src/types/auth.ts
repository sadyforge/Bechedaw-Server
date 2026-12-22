export type MarketplaceRole = "admin" | "user" | "seller";
export type SellerStatus = "none" | "pending" | "approved" | "rejected";

export function effectiveMarketplaceRole(role?: string, sellerStatus?: string): MarketplaceRole {
  if (role === "admin") return "admin";
  if (role === "seller" && sellerStatus === "approved") return "seller";
  return "user";
}

export function hasApprovedSellerAccess(role?: string, sellerStatus?: string): boolean {
  return role === "seller" && sellerStatus === "approved";
}

export interface AuthenticatedUser {
  id: string;
  role: MarketplaceRole;
  sellerStatus: SellerStatus;
  isBanned: boolean;
  suspensionUntil?: Date | null;
}

declare global {
  namespace Express {
    interface Request {
      authUser?: AuthenticatedUser;
    }
  }
}

export {};

