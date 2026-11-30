import { NextRequest, NextResponse } from "next/server";

const MAX_SHARED_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MB

function extractFirstUrl(
  ...candidates: (FormDataEntryValue | null)[]
): string | null {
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
  const file = formData.get("screenshot");

  // Fallback for first-run shares before sw.js controls the page
  if (file instanceof File && file.size > 0) {
    if (
      file.size > MAX_SHARED_IMAGE_BYTES ||
      (file.type && !file.type.toLowerCase().startsWith("image/"))
    ) {
      return NextResponse.redirect(new URL("/", req.url), 303);
    }

    const bytes = Buffer.from(await file.arrayBuffer());
    const payload = JSON.stringify({
      base64: bytes.toString("base64"),
      mimeType: file.type || "image/jpeg",
      fileName: file.name || "screenshot.jpg",
    });

    const html = `<!doctype html>
<html>
  <head><meta charset="utf-8" /><title>Importing screenshot…</title></head>
  <body style="background:#09090b;color:#e4e4e7;font-family:system-ui,sans-serif;padding:24px;">
    <p>Importing screenshot into RepVault…</p>
    <script>
      (async function () {
        try {
          var data = ${payload};
          var binary = atob(data.base64);
          var len = binary.length;
          var arr = new Uint8Array(len);
          for (var i = 0; i < len; i++) arr[i] = binary.charCodeAt(i);
          var blob = new Blob([arr], { type: data.mimeType });
          var cache = await caches.open("repvault-share-target");
          var headers = new Headers({
            "Content-Type": data.mimeType,
            "X-File-Name": encodeURIComponent(data.fileName)
          });
          await cache.put("/shared-screenshot", new Response(blob, { headers: headers }));
          window.location.replace("/?importImage=1");
        } catch (e) {
          window.location.replace("/");
        }
      })();
    </script>
  </body>
</html>`;

    return new NextResponse(html, {
      status: 200,
      headers: { "Content-Type": "text/html; charset=utf-8" },
    });
  }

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
