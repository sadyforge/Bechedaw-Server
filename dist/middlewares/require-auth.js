import { createRemoteJWKSet, jwtVerify } from "jose";
import { mongoDatabase } from "../config/database.js";
import { env } from "../config/env.js";
const jwks = createRemoteJWKSet(new URL(env.BETTER_AUTH_JWKS_URL ?? `${env.BETTER_AUTH_URL}/api/auth/jwks`));
function isActiveSuspension(until) {
    return Boolean(until && until.getTime() > Date.now());
}
export async function requireAuth(request, response, next) {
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
        const users = mongoDatabase.collection("users");
        const user = await users.findOne({ _id: payload.sub });
        if (!user) {
            response.status(401).json({ success: false, message: "Authenticated user was not found" });
            return;
        }
        const authUser = {
            id: payload.sub,
            role: (user.role ?? "user"),
            sellerStatus: (user.sellerStatus ?? "none"),
            isBanned: Boolean(user.isBanned),
            suspensionUntil: user.suspensionUntil ?? null
        };
        if (authUser.isBanned || isActiveSuspension(authUser.suspensionUntil)) {
            response.status(403).json({ success: false, message: "Account access is restricted" });
            return;
        }
        request.authUser = authUser;
        next();
    }
    catch {
        response.status(401).json({ success: false, message: "Invalid or expired token" });
    }
}
