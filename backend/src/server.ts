import { readFileSync } from "node:fs";
import { createServer as createHttpServer } from "node:http";
import { createServer as createHttpsServer } from "node:https";

import { app } from "./app.js";

function parsePort(value: string, name: string): number {
    const port = Number(value);
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
        throw new Error(`${name} must be an integer between 1 and 65535.`);
    }
    return port;
}

const port = parsePort(process.env.PORT ?? "4000", "PORT");
const tlsEnabled = process.env.BONVOY_BACKEND_TLS_ENABLED === "true";

function listenHttp() {
    createHttpServer(app).listen(port, () => {
        console.log(`API listening at http://localhost:${port}`);
    });
}

if (tlsEnabled) {
    const tlsPort = process.env.HTTPS_PORT === undefined
        ? port
        : parsePort(process.env.HTTPS_PORT, "HTTPS_PORT");
    const certPath = process.env.HTTPS_CERT_PATH;
    const keyPath = process.env.HTTPS_KEY_PATH;
    if (!certPath || !keyPath) {
        throw new Error("Backend TLS requires both HTTPS_CERT_PATH and HTTPS_KEY_PATH.");
    }

    createHttpsServer({ cert: readFileSync(certPath), key: readFileSync(keyPath) }, app)
        .listen(tlsPort, () => {
            console.log(`API listening at https://localhost:${tlsPort}`);
            if (tlsPort !== port) listenHttp();
        });
} else {
    listenHttp();
}
