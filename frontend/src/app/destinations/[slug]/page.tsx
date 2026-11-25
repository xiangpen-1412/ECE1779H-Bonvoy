import { DestinationDetail } from "@/features/travel/destinations";

export default async function DestinationPage({ params }: { params: Promise<{ slug: string }> }) {
    const { slug } = await params;
    return <div className="detail-page page-section"><DestinationDetail slug={slug} /></div>;
}
