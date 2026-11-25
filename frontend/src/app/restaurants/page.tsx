import { RestaurantExplorer } from "@/features/taste/restaurant-discovery";

export const metadata = { title: "Explore restaurants" };

export default function RestaurantsPage() {
    return <div className="shell page-section">
        <header className="page-heading">
            <h1 className="editorial-title">Explore restaurants</h1>
            <p className="lede">Find somewhere to eat and see how well it fits your taste.</p>
        </header>
        <RestaurantExplorer />
    </div>;
}
