import { ROUTES } from "@/lib/routes";

const validationOrigin = "https://roamcircle.invalid";
const authPaths = new Set<string>([
    ROUTES.login,
    ROUTES.register,
    ROUTES.verifyEmail,
    ROUTES.forgotPassword,
    ROUTES.resetPassword,
]);

export function safeReturnPath(value: string | null): string {
    if (!value?.startsWith("/") || value.startsWith("//") || value.includes("\\")) {
        return ROUTES.home;
    }

    try {
        const url = new URL(value, validationOrigin);
        const pathname = decodeURIComponent(url.pathname);
        const route = pathname.toLowerCase().replace(/\/+$/, "");

        if (
            url.origin !== validationOrigin ||
            pathname.startsWith("//") ||
            pathname.includes("\\") ||
            authPaths.has(route)
        ) {
            return ROUTES.home;
        }

        return url.pathname + url.search + url.hash;
    } catch {
        return ROUTES.home;
    }
}

export function authHref(page: typeof ROUTES.login | typeof ROUTES.register, returnPath: string | null) {
    const target = safeReturnPath(returnPath);
    return target === ROUTES.home ? page : page + "?redirect=" + encodeURIComponent(target);
}
