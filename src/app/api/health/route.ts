import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export function GET() {
  return NextResponse.json(
    { status: "ok", products: 8, languages: 10 },
    { status: 200 }
  );
}
