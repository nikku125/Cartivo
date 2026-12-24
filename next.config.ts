import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  allowedDevOrigins: ["172.16.197.49", "localhost"],
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
