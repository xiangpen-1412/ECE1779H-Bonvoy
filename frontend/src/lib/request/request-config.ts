const baseUrl = process.env.NEXT_PUBLIC_API_BASE_URL;

export const requestConfig = { baseUrl } as const;

export function getBaseUrl() {
    if (!requestConfig.baseUrl) {
        throw new Error("NEXT_PUBLIC_API_BASE_URL is not configured.");
    }
    
    return requestConfig.baseUrl;
}