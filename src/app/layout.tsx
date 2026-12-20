import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";

// Self-hosted (no request to Google Fonts at build or runtime).
const manrope = localFont({
  src: "../../node_modules/@fontsource-variable/manrope/files/manrope-latin-wght-normal.woff2",
  weight: "200 800",
  display: "swap",
  variable: "--font-manrope",
  fallback: ["system-ui", "-apple-system", "Segoe UI", "sans-serif"],
});

// iOS launch screens (portrait). Each file is the logo on the same background as the
// in-app intro, so the OS launch screen hands over to the animation without a jump.
const LAUNCH: [number, number, number][] = [
  [1320, 2868, 3], // iPhone 16 Pro Max
  [1206, 2622, 3], // iPhone 16 Pro
  [1290, 2796, 3], // iPhone 14 Pro Max – 16 Plus
  [1179, 2556, 3], // iPhone 14 Pro – 16
  [1284, 2778, 3], // iPhone 12/13 Pro Max, 14 Plus
  [1170, 2532, 3], // iPhone 12–14
  [1125, 2436, 3], // iPhone X/XS/11 Pro, 12/13 mini
  [1242, 2688, 3], // iPhone XS Max / 11 Pro Max
  [828, 1792, 2], // iPhone XR / 11
  [750, 1334, 2], // iPhone SE / 8
  [1640, 2360, 2], // iPad Air
  [2048, 2732, 2], // iPad Pro 12.9"
];

export const metadata: Metadata = {
  title: "DitsLys",
  description: "DitsLys — streaming musik dengan lirik tersinkron, playlist, dan antrean pintar.",
  applicationName: "DitsLys",
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "DitsLys",
    startupImage: LAUNCH.map(([w, h, dpr]) => ({
      url: `/splash/launch-${w}x${h}.png`,
      media: `(device-width: ${w / dpr}px) and (device-height: ${h / dpr}px) and (-webkit-device-pixel-ratio: ${dpr}) and (orientation: portrait)`,
    })),
  },
  formatDetection: { telephone: false, email: false, address: false },
  icons: {
    icon: [
      { url: "/icons/favicon-32.png", sizes: "32x32", type: "image/png" },
      { url: "/icons/favicon-16.png", sizes: "16x16", type: "image/png" },
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
    ],
    apple: [{ url: "/icons/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
  other: {
    // Older Android Chrome versions read this instead of the manifest's display mode.
    "apple-mobile-web-app-capable": "yes",
  },
};

// Pinch-zoom stays enabled (WCAG 1.4.4). Inputs use 16px text so iOS doesn't auto-zoom on focus.
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  interactiveWidget: "resizes-content",
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: "#0e0f12" },
    { media: "(prefers-color-scheme: light)", color: "#e9e9ec" },
  ],
};

// Runs before first paint: saved theme, and play the intro only once per session.
const BOOT = `try{var d=document.documentElement;if(localStorage.getItem('ditslys_theme_v1')==='light')d.setAttribute('data-theme','light');if(sessionStorage.getItem('ditslys_intro'))d.classList.add('no-intro');else sessionStorage.setItem('ditslys_intro','1')}catch(e){}`;

// Tap anywhere to skip the intro.
const INTRO_SKIP = `(function(){var el=document.getElementById('intro');if(!el)return;el.addEventListener('click',function(){el.classList.add('intro--skip')});})();`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="id" className={manrope.variable} data-theme="dark" suppressHydrationWarning>
      <body>
        <script dangerouslySetInnerHTML={{ __html: BOOT }} />
        {/* Launch animation: static markup so it shows on the very first frame. */}
        <div id="intro" className="intro" aria-hidden="true" suppressHydrationWarning>
          <div className="intro__mark">
            <span className="intro__ring" />
            <span className="intro__ring intro__ring--2" />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/icons/icon-512.png" alt="" width={512} height={512} fetchPriority="high" />
            <span className="intro__eq">
              <i />
              <i />
              <i />
              <i />
              <i />
            </span>
          </div>
        </div>
        <script dangerouslySetInnerHTML={{ __html: INTRO_SKIP }} />
        {children}
      </body>
    </html>
  );
}
