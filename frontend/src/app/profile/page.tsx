import type { Metadata } from "next";
import AuthRequire from "@/component/auth/auth-require";
import { MyActivity, MyStories } from "@/features/travel/social-actions";
import { ProfileSettings } from "@/features/profile/profile-settings";

export const metadata: Metadata = { title: "Your profile", robots: { index: false } };

export default function ProfilePage() {
    return (
        <AuthRequire>
            <ProfileSettings />
            <div className="shell page-section"><MyActivity /><MyStories /></div>
        </AuthRequire>
    );
}
