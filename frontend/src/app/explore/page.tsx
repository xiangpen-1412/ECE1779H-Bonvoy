import { Suspense } from "react";
import { Explorer } from "@/features/travel/destinations";
import { CardsLoading } from "@/features/travel/travel-ui";

export const metadata = { title: "Explore destinations" };

export default function ExplorePage() {
    return <div className="shell page-section">
        <header className="page-heading">
            <h1 className="editorial-title">Explore destinations</h1>
            <p className="lede">Find a place by name, country, or the things you love to do.</p>
        </header>
        <Suspense fallback={<CardsLoading label="Loading destinations" />}><Explorer /></Suspense>
    </div>;
}
