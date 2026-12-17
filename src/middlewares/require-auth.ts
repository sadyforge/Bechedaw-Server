import type { NextFunction, Request, Response } from "express";
import { createRemoteJWKSet, jwtVerify } from "jose";
import { mongoDatabase } from "../config/database.js";
import { env } from "../config/env.js";
import type { AuthenticatedUser, MarketplaceRole, SellerStatus } from "../types/auth.js";

const jwks = createRemoteJWKSet(new URL(env.BETTER_AUTH_JWKS_URL ?? `${env.BETTER_AUTH_URL}/api/auth/jwks`));

interface MarketplaceUserDocument {
  _id: string;
  role?: string;
  sellerStatus?: string;
  isBanned?: boolean;
  suspensionUntil?: Date | null;
}

function isActiveSuspension(until?: Date | null): boolean {
  return Boolean(until && until.getTime() > Date.now());
}

export async function requireAuth(request: Request, response: Response, next: NextFunction): Promise<void> {
  try {
    const header = request.header("authorization");
    if (!header?.startsWith("Bearer ")) {
      response.status(401).json({ success: false, message: "Authentication required" });
      return;
    }

    const token = header.slice("Bearer ".length).trim();
    const { payload } = await jwtVerify(token, jwks, {
      issuer: env.BETTER_AUTH_JWT_ISSUER,
      audience: env.BETTER_AUTH_JWT_AUDIENCE
    });

    if (typeof payload.sub !== "string") {
      response.status(401).json({ success: false, message: "Invalid authentication subject" });
      return;
    }

    const users = mongoDatabase.collection<MarketplaceUserDocument>("users");
    const user = await users.findOne({ _id: payload.sub });

    if (!user) {
      response.status(401).json({ success: false, message: "Authenticated user was not found" });
      return;
    }

    const authUser: AuthenticatedUser = {
      id: payload.sub,
      role: (user.role ?? "user") as MarketplaceRole,
      sellerStatus: (user.sellerStatus ?? "none") as SellerStatus,
      isBanned: Boolean(user.isBanned),
      suspensionUntil: user.suspensionUntil ?? null
    };

    if (authUser.isBanned || isActiveSuspension(authUser.suspensionUntil)) {
      response.status(403).json({ success: false, message: "Account access is restricted" });
      return;
    }

    request.authUser = authUser;
    next();
  } catch {
    response.status(401).json({ success: false, message: "Invalid or expired token" });
  }
}

