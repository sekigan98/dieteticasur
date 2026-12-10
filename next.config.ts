import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "export",
  turbopack: {root:process.cwd()},
  trailingSlash: true,
};

export default nextConfig;
