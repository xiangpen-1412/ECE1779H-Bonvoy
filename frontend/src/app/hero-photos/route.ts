import { connection } from "next/server";
import { commonsHeroBatch } from "@/features/travel/commons-hero-photos";

export async function GET(request: Request) {
    await connection();
    const exclude = new URL(request.url).searchParams.get("exclude") ?? "";
    const recent = new Set(exclude.slice(0, 400).split(",").filter(id => /^commons-\d{1,12}$/.test(id)).slice(0, 16));
    return Response.json({ photos: await commonsHeroBatch(recent) }, { headers: { "Cache-Control": "no-store" } });
}
