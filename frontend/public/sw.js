const SHARE_CACHE = "repvault-share-target";
const SHARED_IMAGE_KEY = "/shared-screenshot";

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

function extractFirstUrl(...candidates) {
  const urlRegex = /https?:\/\/[^\s]+/i;
  for (const value of candidates) {
    if (typeof value !== "string") continue;
    const match = value.match(urlRegex);
    if (match) return match[0];
  }
  return null;
}

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);

  if (event.request.method === "POST" && url.pathname === "/share") {
    event.respondWith(
      (async () => {
        const formData = await event.request.formData();
        const file = formData.get("screenshot");

        // 1. Handle shared image file
        if (file && typeof file !== "string" && file.size > 0) {
          const cache = await caches.open(SHARE_CACHE);
          const headers = new Headers({
            "Content-Type": file.type || "image/jpeg",
            "X-File-Name": encodeURIComponent(file.name || "screenshot.jpg"),
          });
          await cache.put(SHARED_IMAGE_KEY, new Response(file, { headers }));
          return Response.redirect("/?importImage=1", 303);
        }

        // 2. Fallback to shared URL / text (Instagram Reels, YouTube Shorts)
        const sharedUrl = extractFirstUrl(
          formData.get("url"),
          formData.get("text"),
          formData.get("title")
        );

        if (sharedUrl) {
          return Response.redirect(
            `/?importUrl=${encodeURIComponent(sharedUrl)}`,
            303
          );
        }

        return Response.redirect("/", 303);
      })()
    );
  }
});
