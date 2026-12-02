import countries from "./natural-earth-110m.json" with { type: "json" };

// Natural Earth Admin 0 – Countries 1:110m v5.1.1, public domain.
// https://www.naturalearthdata.com/downloads/110m-cultural-vectors/110m-admin-0-countries/
// https://www.naturalearthdata.com/about/terms-of-use/
// Source archive ne_110m_admin_0_countries_lakes.zip (major lakes excluded from land).
// SHA-256: 5a78a5191732cbd94689be77594ffa9bcf6473ccf670e8b6097b202b86ec2815.
// Each country retains its polygon rings (including islands and holes). SVG paths and
// bounds use tenths of a degree, measured east from 180°W and south from 90°N.
const worldWidth = 3600;
const worldHeight = 1800;
const width = 560;
const height = 300;
const latitudeSpan = 42;
const polarMargin = 4;

function coordinate(params: URLSearchParams, name: string, limit: number) {
    const values = params.getAll(name);
    if (values.length !== 1) return null;
    const raw = values[0];
    if (raw.length > 26 || !/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(raw)) return null;
    const number = Number(raw);
    return Number.isFinite(number) && Math.abs(number) <= limit ? number : null;
}

function label(value: number, positive: string, negative: string) {
    const absolute = Math.abs(value).toFixed(2);
    const direction = value === 0 || Math.abs(value) === 180 ? "" : value > 0 ? positive : negative;
    return absolute + "°" + direction;
}

function boundaries(left: number, top: number, right: number, bottom: number) {
    const shapes: string[] = [];
    // Neighbouring world copies make Russia, Fiji, and other features at the date line continuous.
    for (const shift of [-worldWidth, 0, worldWidth]) {
        if (shift > right || shift + worldWidth < left) continue;
        const paths: string[] = [];
        for (const rings of countries) {
            const visible = rings.filter(({ bounds: [x1, y1, x2, y2] }) =>
                x2 + shift >= left && x1 + shift <= right && y2 >= top && y1 <= bottom);
            if (visible.length) paths.push('<path d="' + visible.map(ring => ring.path).join("") + '"/>');
        }
        shapes.push('<g transform="translate(' + shift + ' 0)">' + paths.join("") + '</g>');
    }
    return shapes.join("");
}

function grid(left: number, top: number, right: number, bottom: number) {
    const lines: string[] = [];
    const north = Math.max(0, top);
    const south = Math.min(worldHeight, bottom);
    for (let x = Math.ceil(left / 100) * 100; x <= right; x += 100) {
        lines.push(`M${x} ${north}V${south}`);
    }
    for (let y = Math.ceil(north / 100) * 100; y <= south; y += 100) {
        lines.push(`M${left} ${y}H${right}`);
    }
    return lines.join("");
}

export function locationMapResponse(params: URLSearchParams): Response {
    const latitude = coordinate(params, "lat", 90);
    const longitude = coordinate(params, "lon", 180);
    if (latitude === null || longitude === null || [...params.keys()].some(key => key !== "lat" && key !== "lon")) {
        return new Response("Expected one valid latitude and longitude.", {
            status: 400, headers: { "Cache-Control": "no-store", "Content-Type": "text/plain; charset=utf-8" },
        });
    }

    // At the poles, show a small neutral margin outside the mapped world so the pin stays visible.
    const limit = 90 - latitudeSpan / 2 + polarMargin;
    const centerLat = Math.min(limit, Math.max(-limit, latitude));
    const centerLon = longitude === 180 ? -180 : longitude;
    const longitudeSpan = latitudeSpan * width / height / Math.max(0.42, Math.cos(centerLat * Math.PI / 180));
    const spanX = longitudeSpan * 10;
    const spanY = latitudeSpan * 10;
    const left = (centerLon + 180) * 10 - spanX / 2;
    const top = (90 - centerLat) * 10 - spanY / 2;
    const right = left + spanX;
    const bottom = top + spanY;
    const markerY = ((90 - latitude) * 10 - top) / spanY * height;
    const coordinates = label(latitude, "N", "S") + " · " + label(longitude, "E", "W");

    const image = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-labelledby="title description">
<title id="title">Destination location map</title>
<desc id="description">The marker locates ${coordinates}. Country boundaries from Natural Earth.</desc>
<rect width="${width}" height="${height}" fill="#eaece6"/>
<svg width="${width}" height="${height}" viewBox="${left} ${top} ${spanX} ${spanY}" preserveAspectRatio="none">
<rect x="${left}" y="0" width="${spanX}" height="${worldHeight}" fill="#d3e5e6"/>
<g fill="#f3ecd8" fill-rule="evenodd" stroke="#9eaa9e" stroke-width="1.1" stroke-linejoin="round">${boundaries(left, top, right, bottom)}</g>
<path d="${grid(left, top, right, bottom)}" fill="none" stroke="#577e7e" stroke-opacity=".24" stroke-width=".7"/>
</svg>
<g transform="translate(${width / 2} ${markerY})" aria-hidden="true">
<circle r="12" fill="#953d30" fill-opacity=".22"/>
<circle r="6.5" fill="#a53c29" stroke="#fff" stroke-width="2.8"/>
</g>
<g font-family="system-ui,sans-serif" fill="#233e3c">
<rect x="12" y="12" width="109" height="25" rx="4" fill="#fffdf6" fill-opacity=".94"/>
<text x="21" y="29" font-size="15" font-weight="600">Location map</text>
<rect x="12" y="${height - 36}" width="176" height="24" rx="4" fill="#fffdf6" fill-opacity=".94"/>
<text x="21" y="${height - 19}" font-size="14">${coordinates}</text>
</g></svg>`;

    return new Response(image, { headers: {
        "Content-Type": "image/svg+xml; charset=utf-8",
        "Cache-Control": "public, max-age=86400",
        "Content-Security-Policy": "default-src 'none'",
        "X-Content-Type-Options": "nosniff",
    } });
}
