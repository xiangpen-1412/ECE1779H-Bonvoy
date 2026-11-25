import type { VerifiedAccessToken } from "../modules/auth/security/access-token.js";

declare global {
    namespace Express {
        interface Request {
            auth?: VerifiedAccessToken;
        }
    }
}