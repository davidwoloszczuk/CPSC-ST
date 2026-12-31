"use server";

import { createWorkspace } from "@/composition";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requestCookies } from "../_lib/request-cookies";

export type OnboardingState = { message: string };

export async function createWorkspaceAction(
  _previous: OnboardingState,
  form: FormData,
): Promise<OnboardingState> {
  const name = z.string().max(120).safeParse(form.get("name"));
  if (!name.success) return { message: "Workspace name must be 1-120 characters." };
  const outcome = await createWorkspace(requestCookies(), name.data);
  if (!outcome.ok) return { message: outcome.message };
  redirect("/upload");
}
