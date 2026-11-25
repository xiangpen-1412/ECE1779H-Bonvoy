import Image from "next/image";
import { Search } from "lucide-react";
import { FeaturedDestinations } from "@/features/travel/destinations";
import { PostFeed } from "@/features/travel/travel-ui";

export default function HomePage() {
    return (
        <>
            <section className="hero" aria-labelledby="home-title">
                <Image className="hero-media" src="/images/destinations/banff.webp" fill priority sizes="100vw" alt="" />
                <div className="shell hero-content">
                    <h1 className="editorial-title" id="home-title">Go somewhere<br />worth sharing.</h1>
                    <p>Find your next place on the map. Meet the travelers who have already been there.</p>
                    <form className="hero-search" action="/explore" role="search" aria-label="Find your next destination">
                        <Search size={20} aria-hidden="true" />
                        <input name="q" type="search" maxLength={100} aria-label="Search destinations" placeholder="Search a place or country" />
                        <button type="submit" className="button button-primary">Search</button>
                    </form>
                </div>
            </section>
            <section className="shell page-section">
                <FeaturedDestinations />
            </section>
            <section className="journal-section" aria-labelledby="journal-title">
                <div className="shell page-section">
                    <div className="section-heading"><h2 className="section-title" id="journal-title">The latest dispatches</h2></div>
                    <PostFeed limit={6} />
                </div>
            </section>
        </>
    );
}
