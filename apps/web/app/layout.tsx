import "@fontsource/barlow-condensed/latin-800-italic.css";
import "@fontsource/barlow-condensed/latin-700.css";
import "@fontsource/inter/latin-400.css";
import "@fontsource/inter/latin-500.css";
import "@fontsource/inter/latin-600.css";
import "@fontsource/inter/latin-700.css";
import "./style.css";
import { brand } from "@legacy/ui";
import GlobalGhostFibers from "@/components/effects/GlobalGhostFibers";
export const viewport = { themeColor: "#111113", colorScheme: "dark" };
export const metadata = {
  title: brand,
  description: "Discover competitive mobile esports in Pakistan.",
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
