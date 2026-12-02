import { readFileSync } from "node:fs";
import { createServer as createHttpServer } from "node:http";
import { createServer as createHttpsServer } from "node:https";

import { app } from "./app.js";

const port = Number(process.env.PORT ?? 4000);

if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("PORT must be an integer between 1 and 65535.");
}

const certPath = process.env.HTTPS_CERT_PATH;
const keyPath = process.env.HTTPS_KEY_PATH;
if (Boolean(certPath) !== Boolean(keyPath)) {
    throw new Error("HTTPS_CERT_PATH and HTTPS_KEY_PATH must be configured together.");
}

const server = certPath && keyPath
    ? createHttpsServer({ cert: readFileSync(certPath), key: readFileSync(keyPath) }, app)
    : createHttpServer(app);

server.listen(port, () => {
    const scheme = certPath ? "https" : "http";
    console.log(`API listening at ${scheme}://localhost:${port}`);
});
