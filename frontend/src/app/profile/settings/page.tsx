import type { Metadata } from "next";
import AuthRequire from "@/component/auth/auth-require";
import { ProfileSettings } from "@/features/profile/profile-settings";

export const metadata: Metadata = { title: "Profile settings", robots: { index: false } };

export default function ProfileSettingsPage() {
    return <AuthRequire><ProfileSettings /></AuthRequire>;
}
