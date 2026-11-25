import Link from "next/link";

export default function NotFound() {
    return <div className="shell page-section page-heading">
        <h1 className="editorial-title">Page not found</h1>
        <p className="lede">This page may have moved or been removed.</p>
        <Link className="text-link" href="/explore">Browse destinations</Link>
    </div>;
}
