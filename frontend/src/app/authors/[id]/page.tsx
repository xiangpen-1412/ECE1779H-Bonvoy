import AuthRequire from "@/component/auth/auth-require";
import { AuthorProfile } from "@/features/travel/social-actions";

export default async function AuthorPage({ params }: { params: Promise<{ id: string }> }) {
    const { id } = await params;
    return <AuthRequire><div className="detail-page page-section"><AuthorProfile key={id} id={id} /></div></AuthRequire>;
}
