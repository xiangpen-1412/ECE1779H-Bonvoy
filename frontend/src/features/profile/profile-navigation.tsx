import Link from "next/link";
import { Bookmark, Grid3X3, MessageCircle, Settings2, UsersRound } from "lucide-react";
import styles from "./profile-navigation.module.css";

const links = [
    { key: "stories", href: "/profile", label: "Stories", icon: Grid3X3 },
    { key: "friends", href: "/circles", label: "Friends", icon: UsersRound },
    { key: "messages", href: "/messages", label: "Messages", icon: MessageCircle },
    { key: "saved", href: "/saved", label: "Saved", icon: Bookmark },
    { key: "settings", href: "/profile/settings", label: "Settings", icon: Settings2 },
] as const;

export function ProfileNavigation({ active }: { active: (typeof links)[number]["key"] }) {
    return <nav className={styles.navigation} aria-label="Your profile">
        {links.map(({ key, href, label, icon: Icon }) => <Link key={key} href={href}
            aria-current={active === key ? "page" : undefined}>
            <Icon size={18} aria-hidden="true" />
            <span>{label}</span>
        </Link>)}
    </nav>;
}
