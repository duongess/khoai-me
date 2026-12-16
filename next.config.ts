import type { NextConfig } from "next";
import path from "node:path";

const nextConfig: NextConfig = {
  distDir: process.env.NODE_ENV === "development" ? ".next-dev" : ".next",
  output: "export",
  images: { unoptimized: true },
  webpack(config, { dev, webpack }) {
    if (!dev) {
      config.plugins.push(new webpack.NormalModuleReplacementPlugin(
        /features\/tree-editor\/ui\/TreeEditor(?:\.tsx)?$/,
        path.resolve(process.cwd(), "src/features/tree-editor/ui/TreeEditor.production.tsx"),
      ));
    }
    return config;
  },
};

export default nextConfig;
