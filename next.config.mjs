/**
 * @type {import('next').NextConfig}
 */
const nextConfig = {
  env: {
    commitTag: process.env.COMMIT_TAG || 'local',
  },
  // Posters come through /imageproxy already; nothing needs Next's optimiser (or sharp)
  images: {
    unoptimized: true,
  },
  turbopack: {
    rules: {
      '*.svg': {
        loaders: ['@svgr/webpack'],
        as: '*.js',
      },
    },
  },
  async redirects() {
    return [
      // Your own profile is just your account settings
      {
        source: '/profile',
        destination: '/profile/settings',
        permanent: false,
      },
      // Old duplicate "main" tabs
      { source: '/settings/main', destination: '/settings', permanent: true },
      {
        source: '/profile/settings/main',
        destination: '/profile/settings',
        permanent: true,
      },
      {
        source: '/users/:userId/settings/main',
        destination: '/users/:userId/settings',
        permanent: true,
      },
    ];
  },
  experimental: {
    scrollRestoration: true,
    largePageDataBytes: 512 * 1000,
  },
};

export default nextConfig;
