import type { Prisma } from "../../../generated/prisma/client.js";

// Keep the location shown on stories, saved places and destination cards consistent.
export const destinationReferenceSelect = {
    id: true,
    slug: true,
    name: true,
    country: true,
    countryCode: true,
    city: true,
    region: true,
    subtitle: true,
    attribution: true,
} satisfies Prisma.DestinationSelect;

export const destinationSelect = {
    ...destinationReferenceSelect,
    summary: true,
    tags: true,
} satisfies Prisma.DestinationSelect;
