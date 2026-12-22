import assert from "node:assert/strict";
import test from "node:test";
import { envSchema } from "./env-schema.js";

test("production requires a configured Better Auth secret", () => {
  assert.equal(envSchema.safeParse({ NODE_ENV: "production" }).success, false);
  assert.equal(envSchema.safeParse({
    NODE_ENV: "production",
    BETTER_AUTH_SECRET: "a-production-secret-with-at-least-32-characters"
  }).success, true);
});

test("development and test may omit the secret, but configured secrets must be long enough", () => {
  assert.equal(envSchema.safeParse({ NODE_ENV: "development" }).success, true);
  assert.equal(envSchema.safeParse({ NODE_ENV: "test" }).success, true);
  assert.equal(envSchema.safeParse({ NODE_ENV: "test", BETTER_AUTH_SECRET: "too-short" }).success, false);
});
