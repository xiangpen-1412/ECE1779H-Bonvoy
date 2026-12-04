import { randomUUID } from "node:crypto";

import { Prisma } from "../../../generated/prisma/client.js";
import { prisma } from "../../../lib/prisma.js";
import { getPlaceDetails } from "../../place/services/place.service.js";

const provider = "geoapify";

function placeSlug(name: string) {
    return name.normalize("NFKD")
        .replace(/\p{M}/gu, "")
        .toLowerCase()
        .replace(/[^\p{L}\p{N}]+/gu, "-")
        .replace(/^-|-$/g, "");
}

type PreparedDestination =
    | { kind: "existing"; id: string }
    | { kind: "import"; place: Awaited<ReturnType<typeof getPlaceDetails>> };

export async function prepareDestination(placeId: string): Promise<PreparedDestination> {
    const destination = await prisma.destination.findUnique({
        where: { provider_externalPlaceId: { provider, externalPlaceId: placeId } },
        select: { id: true },
    });

    if (destination) {
        return { kind: "existing", id: destination.id };
    }

    // Fetch external data before opening the database transaction.
    return { kind: "import", place: await getPlaceDetails(placeId) };
}

export async function resolveDestination(
    tx: Prisma.TransactionClient,
    prepared: PreparedDestination,
): Promise<string> {
    if (prepared.kind === "existing") return prepared.id;

    const place = prepared.place;
    const source = { provider, externalPlaceId: place.placeId };
    const canonical = { provider, canonicalPlaceId: place.canonicalPlaceId };
    const display = { subtitle: place.subtitle, attribution: place.attribution };
    const slugPrefix = Array.from(placeSlug(place.name) || "place").slice(0, 80).join("");
    await tx.destination.createMany({
        data: [{
            ...source,
            ...canonical,
            ...display,
            slug: `${slugPrefix}-${randomUUID()}`,
            name: place.name,
            country: place.country,
            countryCode: place.countryCode ?? null,
            city: place.city,
            region: place.region,
            tags: place.tags,
        }],
        skipDuplicates: true,
    });

    const destination = await tx.destination.findFirstOrThrow({
        where: { OR: [source, canonical] },
        select: { id: true },
    });

    return destination.id;
}
