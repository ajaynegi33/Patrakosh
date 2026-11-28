import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: {
    reactCompiler: true,
  },
  images: {
    // Documents are compressed client-side to WebP and served via R2 presigned URLs (saves Vercel image quota).
    unoptimized: true,
  },
};

export default nextConfig;
