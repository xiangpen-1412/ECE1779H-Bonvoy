import { Suspense } from "react";
import AuthRequire from "@/component/auth/auth-require";
import { NewPost } from "@/features/travel/post-composer";

export const metadata = { title: "Write a travel story" };

export default function NewPostPage() {
    return <Suspense fallback={<div className="shell page-section" role="status">Loading editor…</div>}>
        <AuthRequire><NewPost /></AuthRequire>
    </Suspense>;
}
