import type { NextFunction, Request, Response } from "express";
import { createRemoteJWKSet } from "jose";
import { ObjectId } from "mongodb";
import { fromNodeHeaders } from "better-auth/node";
import { auth } from "../config/auth.js";
import { mongoDatabase } from "../config/database.js";
import { env } from "../config/env.js";
import { verifyBearerToken } from "../security/jwt.js";
import { effectiveMarketplaceRole } from "../types/auth.js";
import type { AuthenticatedUser, SellerStatus } from "../types/auth.js";

const jwks = createRemoteJWKSet(new URL(env.BETTER_AUTH_JWKS_URL ?? `${env.BETTER_AUTH_URL}/api/auth/jwks`));

interface MarketplaceUserDocument {
  _id: string | ObjectId;
  role?: string;
  sellerStatus?: string;
  isBanned?: boolean;
  banReason?: string | null;
  bannedAt?: Date | string | null;
  suspensionUntil?: Date | string | null;
  suspensionReason?: string | null;
}

function isActiveSuspension(until?: Date | string | null): boolean {
  if (!until) return false;
  const untilDate = until instanceof Date ? until : new Date(until);
  return Number.isFinite(untilDate.getTime()) && untilDate.getTime() > Date.now();
}

function toIsoDate(value?: Date | string | null): string | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isFinite(date.getTime()) ? date.toISOString() : null;
}

export async function requireAuth(request: Request, response: Response, next: NextFunction): Promise<void> {
  try {
    const header = request.header("authorization");
    let userId: string | undefined;
    if (header?.startsWith("Bearer ")) {
      const token = header.slice("Bearer ".length).trim();
      userId = await verifyBearerToken(token, jwks, env.BETTER_AUTH_JWT_ISSUER, env.BETTER_AUTH_JWT_AUDIENCE);
    } else {
      const session = await auth.api.getSession({ headers: fromNodeHeaders(request.headers) });
      userId = session?.user?.id;
    }

    if (!userId) {
      response.status(401).json({ success: false, message: "Authentication required" });
      return;
    }

    const users = mongoDatabase.collection<MarketplaceUserDocument>("users");
    const userIds: Array<string | ObjectId> = [userId];
    if (ObjectId.isValid(userId)) userIds.push(new ObjectId(userId));
    const matchingUsers = await users.find({ _id: { $in: userIds } } as never).limit(2).toArray();
    if (matchingUsers.length > 1) {
      response.status(401).json({ success: false, message: "Authenticated user identity is ambiguous" });
      return;
    }
    const user = matchingUsers[0];

    if (!user) {
      response.status(401).json({ success: false, message: "Authenticated user was not found" });
      return;
    }

    const authUser: AuthenticatedUser = {
      id: userId,
      role: effectiveMarketplaceRole(user.role, user.sellerStatus),
      sellerStatus: (user.sellerStatus ?? "none") as SellerStatus,
      isBanned: Boolean(user.isBanned),
      suspensionUntil: user.suspensionUntil
        ? user.suspensionUntil instanceof Date ? user.suspensionUntil : new Date(user.suspensionUntil)
        : null
    };

    if (authUser.isBanned) {
      response.status(403).json({
        success: false,
        code: "ACCOUNT_BANNED",
        message: "Account access is restricted",
        data: { banReason: user.banReason ?? null, bannedAt: toIsoDate(user.bannedAt) }
      });
      return;
    }

    if (isActiveSuspension(authUser.suspensionUntil)) {
      response.status(403).json({
        success: false,
        code: "ACCOUNT_SUSPENDED",
        message: "Account access is temporarily suspended",
        data: {
          suspensionReason: user.suspensionReason ?? null,
          suspensionUntil: toIsoDate(user.suspensionUntil)
        }
      });
      return;
    }

    request.authUser = authUser;
    next();
  } catch {
    response.status(401).json({ success: false, message: "Invalid or expired token" });
  }
}

