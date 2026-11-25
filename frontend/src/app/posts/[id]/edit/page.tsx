import AuthRequire from "@/component/auth/auth-require";
import { EditPost } from "@/features/travel/post-composer";

export const metadata = { title: "Edit your story" };

export default async function EditPostPage({ params }: { params: Promise<{ id: string }> }) {
    const { id } = await params;
    return <AuthRequire><EditPost id={id} /></AuthRequire>;
}
