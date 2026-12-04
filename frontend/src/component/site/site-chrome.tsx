"use client";

import { Suspense } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Compass, House, PenLine, Sparkles, UserRound } from "lucide-react";
import { useAuth } from "@/component/auth/auth-provider";

export function Brand() {
    return (
        <Link className="wordmark" href="/" aria-label="Bonvoy home">
            <Image src="/mountains.svg" width={42} height={28} alt="" priority />
            <span>Bonvoy<span className="wordmark-period">.</span></span>
        </Link>
    );
}

function matches(pathname: string, href: string) {
    if (href === "/profile") {
        return ["/profile", "/circles", "/messages", "/saved"].some(path => pathname === path || pathname.startsWith(path + "/"));
    }
    if (href === "/explore" && (pathname === "/restaurants" || pathname.startsWith("/restaurants/") || pathname.startsWith("/destinations/"))) {
        return true;
    }
    return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(href + "/");
}

function Navigation({ pathname }: { pathname: string }) {
    const { me, status } = useAuth();
    const signedIn = status === "authenticated";
    const discoveryLinks = [
        { href: "/", label: "Home", icon: House },
        { href: "/explore", label: "Explore", icon: Compass },
        { href: "/recommendations", label: "For You", icon: Sparkles },
    ];
    const mobileLinks = [
        ...discoveryLinks.slice(0, 2),
        { href: "/posts/new", label: "Post", icon: PenLine },
        { href: "/recommendations", label: "For You", icon: Sparkles },
        { href: signedIn ? "/profile" : "/login", label: signedIn ? "Profile" : "Sign in", icon: UserRound },
    ];

    return (
        <>
            <header className="site-header">
                <div className="shell site-header-inner">
                    <Brand />
                    <nav className="desktop-nav" aria-label="Main navigation">
                        {discoveryLinks.map(({ href, label }) => (
                            <Link key={href} href={href} aria-current={matches(pathname, href) ? "page" : undefined}>{label}</Link>
                        ))}
                    </nav>
                    <div className="header-actions">
                        <Link href={signedIn ? "/profile" : "/login"} className="header-account"
                            aria-current={signedIn && matches(pathname, "/profile") ? "page" : undefined}>
                            <UserRound size={17} aria-hidden="true" />
                            <span>{me?.user.firstName || "Sign in"}</span>
                        </Link>
                        <Link href="/posts/new" className="button button-primary header-write">
                            <PenLine size={16} aria-hidden="true" /> Write a post
                        </Link>
                    </div>
                </div>
            </header>
            <nav className="mobile-nav" aria-label="Main navigation">
                {mobileLinks.map(({ href, label, icon: Icon }) => (
                    <Link className={label === "Post" ? "mobile-write" : undefined} key={label} href={href} aria-current={matches(pathname, href) ? "page" : undefined}>
                        <Icon size={20} aria-hidden="true" />
                        {label}
                    </Link>
                ))}
            </nav>
        </>
    );
}

function RouteNavigation() {
    const pathname = usePathname();
    if (pathname === "/admin" || pathname.startsWith("/admin/")) return null;
    return <Navigation pathname={pathname} />;
}

export function SiteNavigation() {
    return <Suspense fallback={<Navigation pathname="" />}><RouteNavigation /></Suspense>;
}

export function Footer() {
    return (
        <footer className="site-footer">
            <div className="shell site-footer-inner">
                <Brand />
                <span>A travel journal for the stories you bring home.</span>
                <Link href="/photo-credits">Photo credits</Link>
            </div>
        </footer>
    );
}
