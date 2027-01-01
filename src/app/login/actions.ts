"use server";

import { requestMagicLink } from "@/composition";
import { z } from "zod";
import { requestCookies } from "../_lib/request-cookies";
import { requestOrigin } from "../_lib/request-origin";

export type LoginState = { status: "idle" | "sent" | "error"; message: string };

const LoginSchema = z.object({
  email: z.string().max(254),
  next: z.string().max(500).nullable(),
});

export async function sendLinkAction(_previous: LoginState, form: FormData): Promise<LoginState> {
  const parsed = LoginSchema.safeParse({ email: form.get("email"), next: form.get("next") });
  if (!parsed.success) return { status: "error", message: "Enter a valid email address." };
  const outcome = await requestMagicLink(
    requestCookies(),
    parsed.data.email,
    requestOrigin(),
    parsed.data.next,
  );
  return outcome.ok
    ? { status: "sent", message: "Check your inbox for a sign-in link. It works once." }
    : { status: "error", message: outcome.message };
}
