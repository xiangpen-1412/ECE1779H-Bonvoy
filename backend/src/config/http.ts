const frontendOrigin = process.env.FRONTEND_ORIGIN;

if (!frontendOrigin) {
    throw new Error("FRONTEND_ORIGIN is not defined.");
}

export const httpConfig = {
    frontendOrigin,
};