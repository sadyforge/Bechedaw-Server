import { jwtVerify, type JWTVerifyGetKey } from "jose";

export async function verifyBearerToken(
  token: string,
  key: JWTVerifyGetKey,
  issuer: string,
  audience: string
): Promise<string | undefined> {
  const { payload } = await jwtVerify(token, key, { issuer, audience });
  return typeof payload.sub === "string" ? payload.sub : undefined;
}
