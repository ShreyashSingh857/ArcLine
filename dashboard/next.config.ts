import type { NextConfig } from 'next';

const config: NextConfig = {
  async rewrites() {
    return [
      { source: '/hub-api/:path*', destination: `${process.env.MODULEHUB_INTERNAL_URL ?? 'http://localhost:3002'}/api/:path*` },
      { source: '/api/:path*', destination: `${process.env.API_INTERNAL_URL ?? 'http://localhost:3001'}/api/:path*` },
    ];
  },
};
export default config;
