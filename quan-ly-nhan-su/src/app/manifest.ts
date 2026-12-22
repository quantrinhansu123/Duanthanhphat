import type { MetadataRoute } from "next";

/** Tên và biểu tượng dùng khi cài ứng dụng hoặc thêm vào màn hình chính. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "CWR Construction Management/Quản lý thi công ray hàn liền",
    short_name: "CWRM",
    description: "Hệ thống Quản lý hàn ray — Rail Welding Management System",
    start_url: "/",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#1e3a7a",
    icons: [
      { src: "/logo.png", sizes: "256x256", type: "image/png", purpose: "any" },
    ],
  };
}
