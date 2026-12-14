import { redirect } from "react-router";
import { assertDevelopment } from "~/lib/dev-only.server";
import type { Route } from "./+types/api.logout";
import { destroySession } from "~/lib/session";

export async function action({ request }: Route.ActionArgs) {
  assertDevelopment();
  const cookie = await destroySession(request);

  return redirect("/", {
    headers: { "Set-Cookie": cookie },
  });
}
