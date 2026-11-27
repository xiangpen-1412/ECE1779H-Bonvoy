const secretHex = process.env.JWT_SECRET_HEX;
const issuer = process.env.JWT_ISSUER;
const audience = process.env.JWT_AUDIENCE;

if (
    !secretHex ||
    !/^[0-9a-fA-F]{64}$/.test(secretHex)
) {
    throw new Error(
        "JWT_SECRET_HEX must contain exactly 64 hexadecimal characters.",
    );
}

if (!issuer || !audience) {
    throw new Error(
        "JWT_ISSUER and JWT_AUDIENCE must be configured.",
    );
}

export const jwtConfig = {
    key: Buffer.from(secretHex, "hex"),
    issuer,
    audience,
    adminAudience: `${audience}:admin`,
    accessTokenTtlSeconds: 15 * 60,
};