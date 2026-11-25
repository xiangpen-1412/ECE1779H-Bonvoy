import { PostDetail } from "@/features/travel/post-detail";

export default async function PostPage({ params }: { params: Promise<{ id: string }> }) {
    const { id } = await params;
    return <div className="detail-page page-section"><PostDetail id={id} /></div>;
}
