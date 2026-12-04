import assert from "node:assert/strict";
import test from "node:test";

import { createDestinationPhotoLookup, findWikidataImage } from "../src/modules/destination/services/destination-photo-provider.ts";

const springfieldIllinois = { lat: 39.798, lon: -89.644, title: "Springfield" };
const springfieldMassachusetts = { lat: 42.1015, lon: -72.5898, title: "Springfield" };
const illinois = { provider: "geoapify", canonicalPlaceId: "springfield-il", tags: [] };
const massachusetts = { provider: "geoapify", canonicalPlaceId: "springfield-ma", tags: ["city"] };

test("bundled destination images use exact public identities and show maps separately", async () => {
    const lookup = createDestinationPhotoLookup({
        getPlaceRecord: () => assert.fail("Known covers do not need a provider request"),
        fetch: () => assert.fail("Known covers do not need a Commons request"),
    });
    const covers = [
        ["5126245209c6d853c059aeb5ff863fd24540f00102f901969af30100000000920308434e20546f776572", "cn-tower-toronto"],
        ["51b4121ac6725f5cc0596ad6f79001c64a40f00102f901fc37160200000000920308434e20546f776572", "cn-tower-edmonton"],
        ["514cb49a8c10fa2c405956af3eb72b514440f00101f901c29e000000000000c00206920308506f736974616e6f", "positano"],
        ["515f3f1fc0fd1f5d4059751a2931bee54340f00103f90166b16a2b0300000092031be58c97e4baace7bb8fe6b58ee68a80e69cafe5bc80e58f91e58cba", "beijing-etz"],
        ["51b83c31467fd953c05916562ca803d34540f00103f901651da87e0100000092032056616e61756c6579205374202f20517565656e2053742057202d20534d415254", "vanauley-station"],
    ];
    for (const [canonicalPlaceId, id] of covers) {
        const image = await lookup({ provider: "geoapify", canonicalPlaceId, tags: [] });
        assert.equal(image?.id, id);
        assert.match(image.src, /^\/images\/destinations\//);
        assert.equal(image.kind === "map", id === "vanauley-station");
        assert.match(image.credit.source, /^https:\/\//);
        assert.ok(image.credit.author && image.credit.license && image.credit.licenseUrl);
    }
});

function commonsPhoto(id, file, coordinates, overrides = {}) {
    const path = "a/ab/" + file;
    return {
        pageid: id,
        ns: 6,
        title: "File:" + file,
        coordinates: [{ lat: coordinates.lat, lon: coordinates.lon, globe: "earth" }],
        imageinfo: [{
            width: 2200,
            height: 1400,
            mime: "image/jpeg",
            thumburl: "https://thumb.wikimedia.org/wikipedia/commons/thumb/" + path +
                "/960px-" + file + "?utm_source=commons.wikimedia.org",
            url: "https://upload.wikimedia.org/wikipedia/commons/" + path + "?utm_source=commons.wikimedia.org",
            descriptionurl: "https://commons.wikimedia.org/wiki/File:" + file,
            extmetadata: {
                Artist: { value: '<a href="https://example.org">Ada &amp; Bea</a>' },
                ObjectName: { value: "Springfield town centre" },
                LicenseShortName: { value: "CC BY-SA 4.0" },
                LicenseUrl: { value: "https://creativecommons.org/licenses/by-sa/4.0" },
                Restrictions: { value: "" },
            },
            ...overrides,
        }],
    };
}

const statement = (value, rank = "normal") => ({ rank, mainsnak: { datavalue: { value } } });
const earth = { latitude: 39.798, longitude: -89.644, globe: "http://www.wikidata.org/entity/Q2" };

test("reviewed landmark media loads without third-party calls and preserves usage decisions", async () => {
    const lookup = createDestinationPhotoLookup({ fetch: () => assert.fail("Unexpected remote request") });
    const photo = await lookup({ provider: "wikidata", canonicalPlaceId: "Q131013" });
    assert.match(photo.src, /Q131013\.webp$/);
    assert.ok(photo.credit.author && photo.credit.licenseUrl);
    assert.equal(photo.fallback.kind, "map");
    for (const id of ["Q12495", "Q10285"]) {
        const image = await lookup({ provider: "wikidata", canonicalPlaceId: id });
        assert.equal(image.kind, "map");
        assert.equal(image.credit.source, "https://www.wikidata.org/wiki/" + id);
    }
});

test("new Wikidata destinations resolve ranked, licensed P18 images and retain a coordinate-map fallback", async () => {
    const id = "Q987654321";
    const lookup = createDestinationPhotoLookup({
        getPlaceRecord: () => assert.fail("Wikidata does not use a geocoder"),
        fetch: async url => {
            if (url.hostname === "www.wikidata.org") {
                assert.equal(url.searchParams.get("ids"), id);
                return Response.json({ entities: { [id]: { id, claims: {
                    P18: [statement("Deprecated.jpg", "deprecated"), statement("Ordinary.jpg"), statement("The monument.jpg", "preferred")],
                    P625: [statement(earth)],
                } } } });
            }
            assert.equal(url.searchParams.get("titles"), "File:The monument.jpg|File:Ordinary.jpg");
            const image = commonsPhoto(77, "The_monument.jpg", springfieldIllinois);
            delete image.coordinates;
            image.imageinfo[0].width = 1200;
            image.imageinfo[0].height = 1600;
            return Response.json({ query: { pages: [commonsPhoto(98, "Unrelated.jpg", springfieldIllinois), image] } });
        },
    });
    const photo = await lookup({ provider:"wikidata", canonicalPlaceId:id });
    assert.equal(photo?.id, "commons-77");
    assert.equal(photo.credit.author, "Ada & Bea");
    assert.equal(photo.fallback?.kind, "map");
    assert.equal(photo.fallback.src, "/destination-location-map?lat=39.79800&lon=-89.64400");
});

test("unusable P18 files use only the exact entity's valid Earth coordinate", async () => {
    const id = "Q987654321";
    const photo = await findWikidataImage(id, async url => {
        if (url.hostname === "www.wikidata.org") return Response.json({ entities: { [id]: {id, claims:{
            P18:[statement("Wrong license.jpg")], P625:[statement(earth)],
        }} }});
        const im = commonsPhoto(88, "Wrong_license.jpg", springfieldIllinois);
        im.imageinfo[0].extmetadata.LicenseUrl.value = "https://creativecommons.org/licenses/by-nc/4.0/";
        return Response.json({query:{pages:[im]}});
    });
    assert.equal(photo.kind, "map");
    assert.equal(await findWikidataImage(id, async () => Response.json({entities:{[id]:{id:"Q1",claims:{P625:[statement(earth)]}}}})), null);
    assert.equal(await findWikidataImage(id, async () => Response.json({entities:{[id]:{id,claims:{P625:[statement({...earth,globe:"Mars"})]}}}})), null);
    assert.equal(await findWikidataImage("bad-id", () => assert.fail("An invalid ID must not generate a request")), null);
});

test("uses canonical public coordinates to distinguish same-name towns and returns attribution", async () => {
    const seen = [];
    const lookup = createDestinationPhotoLookup({
        getPlaceRecord: async id => ({
            place_id: id,
            result_type: "city",
            ...(id === illinois.canonicalPlaceId ? springfieldIllinois : springfieldMassachusetts),
        }),
        fetch: async (url, options) => {
            assert.equal(url.origin + url.pathname, "https://commons.wikimedia.org/w/api.php");
            assert.equal(options.redirect, "error");
            assert.equal(url.searchParams.get("generator"), "search");
            assert.match(options.headers["User-Agent"], /^Bonvoy\//);
            assert.doesNotMatch(url.search, /Springfield/i);
            seen.push(url.searchParams.get("gsrsearch"));
            const illinoisPhoto = commonsPhoto(11, "Springfield_IL.jpg", springfieldIllinois);
            const massachusettsPhoto = commonsPhoto(12, "Springfield_MA.jpg", springfieldMassachusetts);
            const portrait = commonsPhoto(13, "Springfield_US.jpg", springfieldIllinois);
            portrait.imageinfo[0].extmetadata.Categories = { value: "Portrait photographs|Springfield, Illinois" };
            return Response.json({ query: { pages: [portrait, illinoisPhoto, massachusettsPhoto] } });
        },
    });

    const [first, second] = await Promise.all([lookup(illinois), lookup(massachusetts)]);

    assert.deepEqual(seen.sort(), [
        'nearcoord:2500m,39.79800,-89.64400 filemime:"image/jpeg" filew:>639 fileh:>359',
        'nearcoord:2500m,42.10150,-72.58980 filemime:"image/jpeg" filew:>639 fileh:>359',
    ]);
    assert.equal(first?.fallback?.kind, "map");
    assert.match(first?.fallback?.src ?? "", /lat=39\.79800&lon=-89\.64400/u);
    const { fallback, ...firstPhoto } = first;
    assert.deepEqual(firstPhoto, {
        id: "commons-11",
        src: "https://thumb.wikimedia.org/wikipedia/commons/thumb/a/ab/Springfield_IL.jpg/960px-Springfield_IL.jpg",
        credit: {
            author: "Ada & Bea",
            title: "Springfield town centre",
            source: "https://commons.wikimedia.org/wiki/File:Springfield_IL.jpg",
            original: "https://upload.wikimedia.org/wikipedia/commons/a/ab/Springfield_IL.jpg",
            license: "CC BY-SA 4.0",
            licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0/",
        },
    });
    assert.equal(second?.id, "commons-12");
    assert.match(second?.fallback?.src ?? "", /lat=42\.10150&lon=-72\.58980/u);
});

test("keeps catalog rows without public evidence and private provider locations out of Commons", async () => {
    const verified = [];
    let requests = 0;
    const lookup = createDestinationPhotoLookup({
        getPlaceRecord: async id => {
            verified.push(id);
            const town = { place_id: id, lat: 40.1, lon: 15.2, result_type: "town" };
            if (id === "address") return { ...town, housenumber: "71" };
            if (id === "private") return { ...town, restrictions: { access: "private" } };
            if (id === "wrong") return { ...town, place_id: "redirected-id" };
            if (id === "raw-private") return { ...town, datasource: { raw: { access: "customers" } } };
            return { ...town, result_type: "street" };
        },
        fetch: async () => {
            requests++;
            return Response.json({});
        },
    });

    assert.equal(await lookup({ provider: null, canonicalPlaceId: null, tags: ["city"] }), null);
    assert.equal(await lookup({ provider: "geoapify", canonicalPlaceId: "untagged", tags: [] }), null);
    assert.equal(await lookup({ provider: "geoapify", canonicalPlaceId: "https://example.org", tags: ["city"] }), null);
    for (const id of ["address", "private", "wrong", "raw-private", "street"]) {
        assert.equal(await lookup({ provider: "geoapify", canonicalPlaceId: id, tags: ["city"] }), null);
    }
    assert.deepEqual(verified, ["untagged", "address", "private", "wrong", "raw-private", "street"]);
    assert.equal(requests, 0);
});

test("rejects mismatched licenses and ineligible URLs for nearby photos", async () => {
    const lookup = createDestinationPhotoLookup({
        getPlaceRecord: async id => ({
            place_id: id,
            categories: ["populated_place.city"],
            ...springfieldIllinois,
        }),
        fetch: async () => {
            const thumbnail = commonsPhoto(1, "Redirect.jpg", springfieldIllinois, {
                thumburl: "https://thumb.wikimedia.org.example.org/wikipedia/commons/thumb/a/ab/Redirect.jpg/960px-Redirect.jpg",
            });
            const source = commonsPhoto(2, "Wrong_source.jpg", springfieldIllinois, {
                descriptionurl: "https://commons.wikimedia.org/wiki/File:Another_file.jpg",
            });
            const license = commonsPhoto(3, "Wrong_license.jpg", springfieldIllinois);
            license.imageinfo[0].extmetadata.LicenseUrl.value = "https://creativecommons.org/licenses/by-nc/4.0/";
            return Response.json({ query: { pages: [thumbnail, source, license] } });
        },
    });
    const image = await lookup(illinois);
    assert.equal(image?.kind, "map");
    assert.match(image?.src ?? "", /^\/destination-location-map\?/u);
});

test("coalesces concurrent requests, honors provider backoff and caches successful metadata", async () => {
    let now = 0;
    let places = 0;
    let requests = 0;
    const lookup = createDestinationPhotoLookup({
        now: () => now,
        getPlaceRecord: async id => {
            places++;
            return { place_id: id, result_type: "city", ...springfieldIllinois };
        },
        fetch: async () => {
            requests++;
            if (requests === 1) return new Response("", { status: 429, headers: { "Retry-After": "600" } });
            return Response.json({ query: { pages: [commonsPhoto(11, "Springfield_IL.jpg", springfieldIllinois)] } });
        },
    });

    assert.deepEqual(await Promise.all([lookup(illinois), lookup(illinois)]), [null, null]);
    now = 599_000;
    assert.equal(await lookup(massachusetts), null);
    assert.equal(places, 1);
    assert.equal(requests, 1);
    now = 600_000;
    assert.equal((await lookup(illinois))?.id, "commons-11");
    assert.equal((await lookup(illinois))?.id, "commons-11");
    assert.equal(places, 2);
    assert.equal(requests, 2);
});

test("discovers photos across a full page of cold recommendations", async () => {
    const lookup = createDestinationPhotoLookup({
        getPlaceRecord: async id => ({ place_id: id, result_type: "city", ...springfieldIllinois }),
        fetch: async () => Response.json({ query: { pages: [commonsPhoto(11, "Springfield_IL.jpg", springfieldIllinois)] } }),
    });
    const destinations = Array.from({ length: 12 }, (_, index) => ({
        ...illinois,
        canonicalPlaceId: "catalog-place-" + index,
    }));
    const photos = await Promise.all(destinations.map(lookup));
    assert.ok(photos.every(photo => photo?.id === "commons-11"));
});

test("a new public map place without a Commons photo receives its own labeled map", async () => {
    const lookup = createDestinationPhotoLookup({
        getPlaceRecord: async id => ({ place_id: id, result_type: "city", ...springfieldIllinois }),
        fetch: async () => Response.json({ query: { pages: [] } }),
    });
    const image = await lookup(illinois);
    assert.equal(image?.kind, "map");
    assert.equal(image?.credit.title, "Destination location map");
    assert.match(image?.src ?? "", /lat=39\.79800&lon=-89\.64400/u);
});
