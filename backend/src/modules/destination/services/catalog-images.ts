export type DestinationImage = {
    id: string;
    src: string;
    kind?: "map";
    objectPosition?: string;
    fallback?: DestinationImage;
    changes?: string;
    credit: { author: string; title: string; source: string; original?: string; license: string; licenseUrl: string };
};

const commons = (file: string) =>
    "https://commons.wikimedia.org/wiki/File:" + encodeURIComponent(file.replaceAll(" ", "_"));

// Provider identities distinguish exact destinations even when display names coincide.
// The photos are bundled Commons renditions. The catalogue stays usable offline from its providers.
export const catalogImages = new Map<string, DestinationImage>([
    ["5126245209c6d853c059aeb5ff863fd24540f00102f901969af30100000000920308434e20546f776572", {
        id: "cn-tower-toronto", src: "/images/destinations/cn-tower-toronto.jpg", objectPosition: "50% 10%",
        credit: { author: "Adam Bishop", title: "CN Tower from Rogers Centre", source: commons("CN Tower from Rogers Centre.jpg"),
            license: "CC BY-SA 4.0", licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0/" },
    }],
    ["51b4121ac6725f5cc0596ad6f79001c64a40f00102f901fc37160200000000920308434e20546f776572", {
        id: "cn-tower-edmonton", src: "/images/destinations/cn-tower-edmonton.jpg", objectPosition: "50% 10%",
        credit: { author: "Kevlar67", title: "CN Tower, Edmonton", source: commons("CN-tower-edm.JPG"),
            license: "Public domain", licenseUrl: commons("CN-tower-edm.JPG") + "#Licensing" },
    }],
    ["514cb49a8c10fa2c405956af3eb72b514440f00101f901c29e000000000000c00206920308506f736974616e6f", {
        id: "positano", src: "/images/destinations/amalfi-coast.webp",
        credit: { author: "GeoO", title: "Positano, Amalfi Coast", source: commons("Positano view, 2023.jpg"),
            license: "CC0 1.0", licenseUrl: "https://creativecommons.org/publicdomain/zero/1.0/" },
    }],
    ["515f3f1fc0fd1f5d4059751a2931bee54340f00103f90166b16a2b0300000092031be58c97e4baace7bb8fe6b58ee68a80e69cafe5bc80e58f91e58cba", {
        id: "beijing-etz", src: "/images/destinations/beijing-etz.jpg",
        credit: { author: "ismo", title: "Beijing Economic and Technological Development Zone",
            source: commons("Beijing Economic and Technological Development Zone - 北京经济技术开发区 - panoramio.jpg"),
            license: "CC BY-SA 3.0", licenseUrl: "https://creativecommons.org/licenses/by-sa/3.0/" },
    }],
    ["51b83c31467fd953c05916562ca803d34540f00103f901651da87e0100000092032056616e61756c6579205374202f20517565656e2053742057202d20534d415254", {
        id: "vanauley-station", src: "/images/destinations/vanauley-station-map.webp", kind: "map",
        credit: { author: "City of Toronto street data", title: "Station location map at Vanauley Street and Queen Street West",
            source: "https://open.toronto.ca/dataset/toronto-centreline-tcl/",
            license: "Open Government Licence – Toronto", licenseUrl: "https://open.toronto.ca/open-data-licence/" },
    }],
]);
