import { z } from "zod";

export const registrationSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.email(),
  password: z.string().min(6).regex(/[A-Z]/, "Password must contain an uppercase letter").regex(/[a-z]/, "Password must contain a lowercase letter"),
  image: z.url().optional(),
  // Public registration is limited to buyer ("buy") and pending seller ("sell").
  // Admin accounts are provisioned only by the trusted seed script.
  registrationIntent: z.enum(["buy", "sell"]),
  businessName: z.string().trim().min(2).max(120).optional(),
  businessDescription: z.string().trim().min(10).max(1000).optional()
});

export type RegistrationInput = z.infer<typeof registrationSchema>;

export function resolveRegistrationAccess(intent: RegistrationInput["registrationIntent"]) {
  if (intent === "sell") {
    return { role: "seller" as const, sellerStatus: "pending" as const };
  }

  return { role: "user" as const, sellerStatus: "none" as const };
}
