import { readFileSync } from "node:fs";
import { isIP } from "node:net";
import type { Request } from "express";
import { Reader } from "mmdb-lib";

const countries = new Reader(readFileSync(
    new URL(import.meta.resolve("@ip-location-db/asn-country-mmdb/asn-country.mmdb")),
));
const regionNames = new Intl.DisplayNames(["en"], { type: "region" });

export function getClientIp(req: Request): string | null {
    // In the cluster, Nginx supplies the address forwarded by the public HTTP load balancer.
    const source = process.env.KUBERNETES_SERVICE_HOST
        ? req.get("X-Bonvoy-Client-IP")
        : req.socket.remoteAddress;
    const ip = source?.trim().replace(/^::ffff:(?=\d+\.)/i, "");
    return ip && !ip.includes("%") && isIP(ip) ? ip : null;
}

export function getIpCountry(ip: string | null): string | null {
    if (!ip) return null;
    const record = countries.get(ip);
    if (!record || !("country_code" in record)) return null;
    const code = record.country_code;
    return typeof code === "string" && /^[A-Z]{2}$/.test(code) ? regionNames.of(code) ?? null : null;
}
