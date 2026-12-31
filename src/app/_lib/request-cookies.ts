import type { CookieAdapter } from "@/composition";
import { cookies } from "next/headers";

type CookieStore = ReturnType<typeof cookies>;
type SetOptions = NonNullable<Parameters<CookieStore["set"]>[2]>;

export function requestCookies(): CookieAdapter {
  const store = cookies();
  return {
    getAll: () => store.getAll().map(({ name, value }) => ({ name, value })),
    setAll: (list) => {
      try {
        for (const { name, value, options } of list)
          store.set(name, value, (options ?? {}) as SetOptions);
      } catch {
        return;
      }
    },
  };
}
