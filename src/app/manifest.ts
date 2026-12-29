import type { MetadataRoute } from "next";

// What a phone reads when someone adds Sidequest to their home screen. A manifest can't
// read CSS variables: the two colors are the light `band` and `bg` tokens.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Sidequest",
    short_name: "Sidequest",
    description: "Plan trips together and split costs without the awkward chats.",
    start_url: "/trips",
    display: "standalone",
    theme_color: "#1f5a78",
    background_color: "#f3f7f9",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
