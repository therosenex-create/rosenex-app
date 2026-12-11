import type { MetadataRoute } from "next";

// Lets staff and crews "Add to Home Screen" on iPhone/Android and open the app full screen.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Rosenex Business App",
    short_name: "Rosenex",
    description: "Rosenex operations: time clock, tasks, daily reports, approvals and projects.",
    start_url: "/",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#001233",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon-maskable.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
