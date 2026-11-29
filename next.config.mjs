/** @type {import('next').NextConfig} */

const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // En-têtes de sécurité. La politique d'encadrement
  // (`Content-Security-Policy: frame-ancestors`) est posée par le
  // middleware, qui peut ainsi lire `FRAME_ANCESTORS` **à l'exécution**,
  // sans reconstruire l'application.
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
    ];
  },
};

export default nextConfig;
