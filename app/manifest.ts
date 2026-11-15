import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Classroom Captions",
    short_name: "Captions",
    description: "Live captions and sign recognition for the classroom.",
    start_url: "/dashboard",
    scope: "/",
    display: "standalone",
    background_color: "#f1f3fb",
    theme_color: "#2b22c4",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
