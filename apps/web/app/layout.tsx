import "@fontsource/barlow-condensed/latin-800-italic.css";
import "@fontsource/barlow-condensed/latin-700.css";
import "@fontsource/inter/latin-400.css";
import "@fontsource/inter/latin-500.css";
import "@fontsource/inter/latin-600.css";
import "@fontsource/inter/latin-700.css";
import "./style.css";
import { brand } from "@legacy/ui";
import GlobalGhostFibers from "@/components/effects/GlobalGhostFibers";
function siteOrigin() {
  const raw =
    process.env.NEXT_PUBLIC_SITE_URL ||
    process.env.VERCEL_PROJECT_PRODUCTION_URL ||
    process.env.VERCEL_URL;
  if (!raw) return new URL("http://127.0.0.1:3100");
  try {
    return new URL(/^https?:\/\//.test(raw) ? raw : `https://${raw}`);
  } catch {
    return new URL("http://127.0.0.1:3100");
  }
}
export const viewport = { themeColor: "#111113", colorScheme: "dark" };
export const metadata = {
  metadataBase: siteOrigin(),
  title: brand,
  description: "Discover competitive mobile esports in Pakistan.",
  openGraph: {
    title: brand,
    description: "Discover competitive mobile esports in Pakistan.",
  },
  robots: { index: false, follow: false },
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <GlobalGhostFibers />
        <div className="site">{children}</div>
      </body>
    </html>
  );
}
