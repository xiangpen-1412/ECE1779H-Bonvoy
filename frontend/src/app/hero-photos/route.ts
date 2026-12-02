import { connection } from "next/server";
import { commonsHeroBatch } from "@/features/travel/commons-hero-photos";

export async function GET() {
    await connection();
    return Response.json({ photos: await commonsHeroBatch() }, { headers: { "Cache-Control": "no-store" } });
}
