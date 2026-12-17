export type MarketplaceRole = "admin" | "user" | "seller";
export type SellerStatus = "none" | "pending" | "approved" | "rejected";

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

