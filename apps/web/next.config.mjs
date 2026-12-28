const nextConfig = {
  transpilePackages: ["@legacy/ui", "@legacy/shared"],
  devIndicators: false,
  compress: true,
  poweredByHeader: false,
  experimental: {
    optimizePackageImports: ["lucide-react", "motion"],
  },
};

export default nextConfig;
