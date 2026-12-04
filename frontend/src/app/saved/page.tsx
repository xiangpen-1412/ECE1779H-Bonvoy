import AuthRequire from "@/component/auth/auth-require";
import { SavedStories } from "@/features/travel/social-actions";
import { ProfileNavigation } from "@/features/profile/profile-navigation";

export const metadata = { title: "Saved stories", robots: { index: false } };

export default function SavedPage() {
    return <AuthRequire><div className="shell page-section">
        <ProfileNavigation active="saved" />
        <header className="page-heading"><h1 className="editorial-title">Saved stories</h1><p className="lede">Places and stories to come back to.</p></header>
        <SavedStories />
    </div></AuthRequire>;
}
