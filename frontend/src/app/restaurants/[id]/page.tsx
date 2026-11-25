import { RestaurantDetail } from "@/features/taste/restaurant-discovery";

export const metadata = { title: "Restaurant" };

export default async function RestaurantPage({ params }: { params: Promise<{ id: string }> }) {
    const { id } = await params;
    return <div className="detail-page page-section"><RestaurantDetail key={id} id={id} /></div>;
}
