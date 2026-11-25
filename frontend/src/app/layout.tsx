import type { Metadata } from "next";
import Providers from "@/app/providers";
import { Footer, SiteNavigation } from "@/component/site/site-chrome";
import "./globals.css";

export const metadata: Metadata = {
    title: { default: "Bonvoy — A travel journal", template: "%s | Bonvoy" },
    description: "Discover remarkable places and share the stories you bring home.",
    icons: { icon: "/mountains.svg" },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
    return (
        <html lang="en">
            <body>
                <Providers>
                    <a className="skip-link" href="#main-content">Skip to content</a>
                    <SiteNavigation />
                    <main id="main-content" className="site-main">{children}</main>
                    <Footer />
                </Providers>
            </body>
        </html>
    );
}
