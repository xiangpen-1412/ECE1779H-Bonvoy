import { readFileSync } from "node:fs";
import { createServer as createHttpServer } from "node:http";
import { createServer as createHttpsServer } from "node:https";

import { app } from "./app.js";

const port = Number(process.env.PORT ?? 4000);

if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("PORT must be an integer between 1 and 65535.");
}

const tlsEnabled = process.env.BONVOY_BACKEND_TLS_ENABLED === "true";

function createServer() {
    if (!tlsEnabled) return createHttpServer(app);

    const certPath = process.env.HTTPS_CERT_PATH;
    const keyPath = process.env.HTTPS_KEY_PATH;
    if (!certPath || !keyPath) {
        throw new Error("Backend TLS requires both HTTPS_CERT_PATH and HTTPS_KEY_PATH.");
    }

    return createHttpsServer({ cert: readFileSync(certPath), key: readFileSync(keyPath) }, app);
}

createServer().listen(port, () => {
    const scheme = tlsEnabled ? "https" : "http";
    console.log(`API listening at ${scheme}://localhost:${port}`);
});
