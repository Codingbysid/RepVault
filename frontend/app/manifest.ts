import type { MetadataRoute } from "next";

type ExtendedManifest = MetadataRoute.Manifest & {
  share_target?: {
    action: string;
    method: "GET" | "POST";
    enctype?: "application/x-www-form-urlencoded" | "multipart/form-data";
    params: {
      title?: string;
      text?: string;
      url?: string;
      files?: Array<{
        name: string;
        accept: string | string[];
      }>;
    };
  };
};

export default function manifest(): ExtendedManifest {
  return {
    name: "RepVault — AI Workout Library",
    short_name: "RepVault",
    description:
      "Turn Reels, Shorts, and screenshots into structured, gear-aware workouts.",
    start_url: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#FAF9F6",
    theme_color: "#FAF9F6",
    categories: ["fitness", "health", "lifestyle"],
    icons: [
      {
        src: "/icons/icon-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
    share_target: {
      action: "/share",
      method: "POST",
      enctype: "multipart/form-data",
      params: {
        title: "title",
        text: "text",
        url: "url",
        files: [
          {
            name: "screenshot",
            accept: ["image/*"],
          },
        ],
      },
    },
  };
}
