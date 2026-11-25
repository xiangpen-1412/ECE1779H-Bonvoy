import { AppError } from "../common/errors/app-error.js";

export function getGeoapifyApiKey(): string {
    const key = process.env.GEOAPIFY_API_KEY?.trim();

    if (!key) {
        throw new AppError({
            statusCode: 503,
            code: "PLACE_SEARCH_NOT_CONFIGURED",
            message: "Place lookup is not configured.",
        });
    }

    return key;
}
