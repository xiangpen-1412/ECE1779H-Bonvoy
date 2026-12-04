import type { Metadata } from "next";
import AuthRequire from "@/component/auth/auth-require";
import { ProfileHome } from "@/features/profile/profile-home";

export const metadata: Metadata = { title: "Your profile", robots: { index: false } };

export default function ProfilePage() {
    return (
        <AuthRequire>
            <div className="detail-page page-section"><ProfileHome /></div>
        </AuthRequire>
    );
}
