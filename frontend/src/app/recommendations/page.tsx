import { Recommendations } from "@/features/taste/recommendations";

export const metadata = { title: "Your recommendations" };

export default function RecommendationsPage() {
    return <div className="shell page-section"><Recommendations /></div>;
}
