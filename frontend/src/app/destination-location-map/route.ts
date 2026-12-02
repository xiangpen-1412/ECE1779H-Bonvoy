import { connection } from "next/server";
import { locationMapResponse } from "./location-map";

export async function GET(request: Request) {
    await connection();
    return locationMapResponse(new URL(request.url).searchParams);
}
