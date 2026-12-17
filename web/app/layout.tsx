import type { Metadata, Viewport } from "next";
import "./globals.css";
import StageCanvas from "@/components/stage/StageCanvas";
import SmoothScroll from "@/components/motion/SmoothScroll";
import Nav from "@/components/nav/Nav";
import Intro from "@/components/motion/Intro";
import Reveals from "@/components/motion/Reveals";
import ModeNotice from "@/components/mode/ModeNotice";

export const metadata: Metadata = {
  title: "Truce — fair ticket ballots on Fiber",
  description: "Enter a ballot and your money is locked, not spent. Winners pay within seconds over Fiber. Everyone else's money never moved.",
};
export const viewport: Viewport = { themeColor: "#06070a", width: "device-width", initialScale: 1, viewportFit: "cover" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link rel="preload" href="/fonts/sporting-bold.woff2" as="font" type="font/woff2" crossOrigin="" />
        <link rel="preload" href="/fonts/ronzino-regular.woff2" as="font" type="font/woff2" crossOrigin="" />
        <link rel="preload" href="/fonts/array-boldwide.woff2" as="font" type="font/woff2" crossOrigin="" />
        <link rel="preload" href="/fonts/array-bold.woff2" as="font" type="font/woff2" crossOrigin="" />
      </head>
      <body>
        <StageCanvas />
        <SmoothScroll />
        <Intro />
        <Reveals />
        <Nav />
        {children}
        <ModeNotice />
      </body>
    </html>
  );
}
