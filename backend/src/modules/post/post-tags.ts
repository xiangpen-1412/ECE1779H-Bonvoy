export function normalizePostTag(value: string): string {
    return value.normalize("NFC").toLowerCase().normalize("NFC");
}

export function extractPostTags(content: string): string[] {
    const tags = new Set<string>();

    for (const match of content.matchAll(/[#＃]([\p{L}\p{N}_][\p{L}\p{M}\p{N}_]*)/gu)) {
        tags.add(normalizePostTag(match[1]));
    }

    return [...tags];
}
