import { NextResponse, type NextRequest } from "next/server";
import { requireAdmin } from "@/lib/session";

/** /demo — показати програму з вигаданими даними; /demo?off=1 — повернутись до справжніх. Справжня база не змінюється. */
export async function GET(req: NextRequest) {
  await requireAdmin();
  const off = req.nextUrl.searchParams.has("off");
  const res = NextResponse.redirect(new URL("/", req.url));
  if (off) res.cookies.delete("kt-demo");
  else res.cookies.set("kt-demo", "1", { path: "/", sameSite: "lax", httpOnly: true, maxAge: 60 * 60 * 24 });
  return res;
}
