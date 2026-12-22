import assert from "node:assert/strict";
import test from "node:test";
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from "jose";
import { verifyBearerToken } from "./jwt.js";

const issuer = "https://auth.example.test";
const audience = "https://api.example.test";

async function createToken(overrides: {
  issuer?: string;
  audience?: string;
  expirationTime?: number | string;
  role?: string;
} = {}) {
  const { privateKey, publicKey } = await generateKeyPair("RS256");
  const publicJwk = await exportJWK(publicKey);
  const key = createLocalJWKSet({ keys: [{ ...publicJwk, kid: "test-key", alg: "RS256", use: "sig" }] });
  const token = await new SignJWT(overrides.role ? { role: overrides.role } : {})
    .setProtectedHeader({ alg: "RS256", kid: "test-key" })
    .setIssuer(overrides.issuer ?? issuer)
    .setAudience(overrides.audience ?? audience)
    .setSubject("buyer-id")
    .setExpirationTime(overrides.expirationTime ?? "1h")
    .sign(privateKey);
  return { token, key };
}

test("JWT verification validates the token and returns only its subject, not a claimed role", async () => {
  const { token, key } = await createToken({ role: "admin" });
  assert.equal(await verifyBearerToken(token, key, issuer, audience), "buyer-id");
});

test("JWT verification rejects expired, wrong-issuer, wrong-audience and tampered tokens", async () => {
  const expired = await createToken({ expirationTime: Math.floor(Date.now() / 1000) - 60 });
  await assert.rejects(verifyBearerToken(expired.token, expired.key, issuer, audience));

  const wrongIssuer = await createToken({ issuer: "https://other.example.test" });
  await assert.rejects(verifyBearerToken(wrongIssuer.token, wrongIssuer.key, issuer, audience));

  const wrongAudience = await createToken({ audience: "https://other.example.test" });
  await assert.rejects(verifyBearerToken(wrongAudience.token, wrongAudience.key, issuer, audience));

  const valid = await createToken();
  const parts = valid.token.split(".");
  const signature = parts[2]!;
  parts[2] = `${signature[0] === "A" ? "B" : "A"}${signature.slice(1)}`;
  await assert.rejects(verifyBearerToken(parts.join("."), valid.key, issuer, audience));
});
