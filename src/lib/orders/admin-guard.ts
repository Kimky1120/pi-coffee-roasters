import "server-only";

import { notFound, redirect } from "next/navigation";
import { getSessionUser, getStaffRole } from "@/lib/orders/server";

/** For admin pages: guests go to login, non-staff get a plain 404. */
export async function requireStaffPage() {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  const role = await getStaffRole(user.id);
  if (!role) notFound();
  return { user, role };
}
