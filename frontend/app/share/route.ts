import { NextRequest, NextResponse } from "next/server";

function extractFirstUrl(...candidates: (FormDataEntryValue | null)[]): string | null {
  const urlRegex = /https?:\/\/[^\s]+/i;
  for (const value of candidates) {
    if (typeof value !== "string") continue;
    const match = value.match(urlRegex);
    if (match) return match[0];
  }
  return null;
}

export async function POST(req: NextRequest) {
  const formData = await req.formData();
  const sharedUrl = extractFirstUrl(
    formData.get("url"),
    formData.get("text"),
    formData.get("title")
  );

  const destination = sharedUrl
    ? `/?importUrl=${encodeURIComponent(sharedUrl)}`
    : "/";

  return NextResponse.redirect(new URL(destination, req.url), 303);
}

export async function GET(req: NextRequest) {
  return NextResponse.redirect(new URL("/", req.url), 303);
}
