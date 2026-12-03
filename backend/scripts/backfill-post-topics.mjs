import { createHash } from "node:crypto";
import { parseArgs } from "node:util";
import pg from "pg";

const usage = "node scripts/backfill-post-topics.mjs (--status|--dry-run|--apply) " +
    "--environment <local|staging|production> [--batch-size <1-200>] [--max-batches <1-50>] " +
    "[--expected-plan <dry-run-plan>]";

class BackfillError extends Error {}

function boundedNumber(value, defaultValue, maximum) {
    if (value === undefined) return defaultValue;
    if (!/^[1-9][0-9]*$/u.test(value) || Number(value) > maximum) {
        throw new BackfillError("invalid_batch_budget");
    }
    return Number(value);
}

function options() {
    const { values } = parseArgs({ options: {
        status: { type: "boolean" }, "dry-run": { type: "boolean" }, apply: { type: "boolean" },
        environment: { type: "string" }, "batch-size": { type: "string" }, "max-batches": { type: "string" },
        "expected-plan": { type: "string" },
    } });
    const modes = ["status", "dry-run", "apply"].filter(mode => values[mode]);
    if (modes.length > 1 || !["local", "staging", "production"].includes(values.environment)) {
        throw new BackfillError("explicit_environment_required");
    }
    const mode = modes[0] ?? "dry-run";
    const expectedPlan = values["expected-plan"];
    if (mode === "apply" && !/^[0-9a-f]{64}$/u.test(expectedPlan ?? "")) {
        throw new BackfillError("expected_dry_run_plan_required");
    }
    const batchSize = boundedNumber(values["batch-size"], 200, 200);
    const maxBatches = boundedNumber(values["max-batches"], 10, 50);
    return { mode, environment: values.environment, batchSize, maxBatches, expectedPlan };
}

function connection(options) {
    const connectionString = process.env.DATABASE_URL;
    let database;
    try {
        database = new URL(connectionString);
    } catch {
        throw new BackfillError("invalid_database_url");
    }
    if (!["postgres:", "postgresql:"].includes(database.protocol) || !database.hostname ||
        database.pathname.length <= 1 || (database.searchParams.get("schema") ?? "public") !== "public") {
        throw new BackfillError("invalid_database_url");
    }
    const client = new pg.Client({ connectionString, application_name: "bonvoy-post-topics",
        connectionTimeoutMillis: 5_000, statement_timeout: 15_000, lock_timeout: 2_000,
        idle_in_transaction_session_timeout: 15_000 });
    const { host, port, database: databaseName } = client.connectionParameters;
    if (options.environment === "local" && !["localhost", "127.0.0.1", "::1"].includes(host)) {
        throw new BackfillError("local_database_must_use_loopback");
    }
    const target = [host, port, databaseName, "public"];
    return { client, target };
}

async function status(client, version) {
    const { rows: [row] } = await client.query(`
        SELECT
            count(*) FILTER (WHERE "topic_version" < $1 AND "suspended_at" IS NULL) AS pending_active,
            count(*) FILTER (WHERE "topic_version" < $1 AND "suspended_at" IS NOT NULL) AS pending_suspended,
            count(*) FILTER (WHERE "topic_version" = $1 AND "suspended_at" IS NULL) AS current_active,
            count(*) FILTER (WHERE "topic_version" = $1 AND "suspended_at" IS NOT NULL) AS current_suspended,
            count(*) FILTER (WHERE "topic_version" > $1 AND "suspended_at" IS NULL) AS newer_active,
            count(*) FILTER (WHERE "topic_version" > $1 AND "suspended_at" IS NOT NULL) AS newer_suspended
        FROM "public"."posts"`, [version]);
    return Object.fromEntries(["pending", "current", "newer"].map(state => [state, {
        active: Number(row[`${state}_active`]), suspended: Number(row[`${state}_suspended`]),
    }]));
}

const selectedFields = `"id", "title", "content", "topic_version" AS version, "suspended_at" IS NOT NULL AS suspended`;

async function readBatch(client, version, batchSize, cursor) {
    const { rows } = await client.query(`
        SELECT ${selectedFields}
        FROM "public"."posts"
        WHERE "topic_version" < $1
          ${cursor ? `AND ("topic_version", "id") > ($3::int, $4::uuid)` : ""}
        ORDER BY "topic_version", "id"
        LIMIT $2`, cursor ? [version, batchSize, cursor.version, cursor.id] : [version, batchSize]);
    return rows;
}

async function transaction(client, begin, callback) {
    await client.query(begin);
    try {
        const result = await callback();
        await client.query("COMMIT");
        return result;
    } catch (error) {
        await client.query("ROLLBACK").catch(() => undefined);
        throw error;
    }
}

function splitCount() {
    return { active: 0, suspended: 0 };
}

const progress = { plannedBatches: 0, committedBatches: 0, scanned: splitCount(),
    withTopics: splitCount(), updated: splitCount(), updatedWithTopics: splitCount(), conflicts: splitCount(),
    plannedByTopic: Object.create(null), updatedByTopic: Object.create(null) };

function countTopics(counts, keys, state) {
    for (const key of keys) (counts[key] ??= splitCount())[state]++;
}

async function makePlan(client, target, config, matcher) {
    return transaction(client, "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY", async () => {
        const { version, derive, inputHash } = matcher;
        const before = await status(client, version);
        const digest = createHash("sha256").update(JSON.stringify([
            "bonvoy-post-topic-backfill-v1", config.environment, target, version, config.batchSize, config.maxBatches,
            before.pending,
        ]));
        const batches = [];
        let cursor;
        for (let i = 0; i < config.maxBatches; i++) {
            const rows = await readBatch(client, version, config.batchSize, cursor);
            if (!rows.length) break;
            // Retain IDs and digests only while planning. Text is rechecked against these before write.
            const plannedRows = rows.map(row => {
                const hash = inputHash(row.title, row.content);
                const keys = [...new Set(derive(row.title, row.content))];
                if (keys.some(key => typeof key !== "string" || !/^[a-z][a-z0-9-]{0,63}$/u.test(key))) {
                    throw new BackfillError("invalid_derived_topic_key");
                }
                const state = row.suspended ? "suspended" : "active";
                progress.scanned[state]++;
                if (keys.length) progress.withTopics[state]++;
                countTopics(progress.plannedByTopic, keys, state);
                digest.update(JSON.stringify([row.id, row.version, row.suspended, hash, keys]));
                return { id: row.id, version: row.version, suspended: row.suspended, hash, keys };
            });
            batches.push(plannedRows);
            progress.plannedBatches++;
            const last = rows.at(-1);
            cursor = { id: last.id, version: last.version };
            if (rows.length < config.batchSize) break;
        }
        return { plan: digest.digest("hex"), batches, before };
    });
}

async function approvedInputs(client, planned, inputHash) {
    const { rows } = await client.query(`
        SELECT ${selectedFields}
        FROM "public"."posts"
        WHERE "id" = ANY($1::uuid[])`, [planned.map(row => row.id)]);
    const byId = new Map(rows.map(row => [row.id, row]));
    return planned.flatMap(expected => {
        const row = byId.get(expected.id);
        if (!row || row.version !== expected.version || row.suspended !== expected.suspended ||
            inputHash(row.title, row.content) !== expected.hash) return [];
        return [{ ...row, keys: expected.keys, hash: expected.hash }];
    });
}

async function updateUnchanged(client, version, approved) {
    if (!approved.length) return new Set();
    const values = [version];
    const tuples = approved.map(({ id, title, content, version: priorVersion, suspended, keys, hash }) => {
        const start = values.length + 1;
        values.push(id, title, content, priorVersion, suspended, keys, hash);
        return `($${start}::uuid, $${start + 1}::text, $${start + 2}::text, $${start + 3}::int, ` +
            `$${start + 4}::boolean, $${start + 5}::text[], $${start + 6}::char(64))`;
    });
    // Raw SQL avoids Prisma's updatedAt handling. Match the approved text and version at write time.
    const { rows } = await client.query(`
        UPDATE "public"."posts" AS post
        SET "topic_keys" = input.keys, "topic_version" = $1, "topic_input_hash" = input.hash
        FROM (VALUES ${tuples.join(", ")}) AS input(id, title, content, version, suspended, keys, hash)
        WHERE post.id = input.id AND post.title = input.title AND post.content = input.content
          AND post.topic_version = input.version AND (post.suspended_at IS NOT NULL) = input.suspended
        RETURNING post.id`, values);
    return new Set(rows.map(row => row.id));
}

async function applyBatches(client, batches, matcher) {
    for (const batch of batches) {
        const updated = await transaction(client, "BEGIN ISOLATION LEVEL READ COMMITTED", async () => {
            const approved = await approvedInputs(client, batch, matcher.inputHash);
            return updateUnchanged(client, matcher.version, approved);
        });
        progress.committedBatches++;
        for (const row of batch) {
            const state = row.suspended ? "suspended" : "active";
            if (updated.has(row.id)) {
                progress.updated[state]++;
                if (row.keys.length) progress.updatedWithTopics[state]++;
                countTopics(progress.updatedByTopic, row.keys, state);
            } else {
                progress.conflicts[state]++;
            }
        }
    }
}

async function compiledMatcher() {
    const [topics, writes] = await Promise.all([
        import("../dist/modules/post/post-topics.js"), import("../dist/modules/post/post-topic-write.js"),
    ]).catch(() => { throw new BackfillError("build_backend_before_running"); });
    const { POST_TOPIC_VERSION: version, derivePostTopicKeys: derive } = topics;
    const inputHash = writes.postTopicInputHash;
    if (!Number.isInteger(version) || version < 1 || typeof derive !== "function" || typeof inputHash !== "function") {
        throw new BackfillError("invalid_topic_matcher");
    }
    return { version, derive, inputHash };
}

try {
    if (process.argv.length === 3 && process.argv[2] === "--help") {
        console.log(JSON.stringify({ ok: true, usage }));
    } else {
        const config = options();
        const matcher = await compiledMatcher();
        const { client, target } = connection(config);
        try {
            await client.connect();
            const { mode, environment, batchSize, maxBatches } = config;
            const { version } = matcher;
            const preview = mode === "status" ? { before: await status(client, version) }
                : await makePlan(client, target, config, matcher);
            if (mode === "apply") {
                if (preview.plan !== config.expectedPlan) throw new BackfillError("dry_run_plan_changed");
                await applyBatches(client, preview.batches, matcher);
            }
            const after = mode === "apply" ? await status(client, version) : preview.before;
            console.log(JSON.stringify({ ok: true, mode, environment, version, batchSize, maxBatches,
                plan: preview.plan, before: preview.before, ...progress, after }));
        } finally {
            await client.end().catch(() => undefined);
        }
    }
} catch (error) {
    const sqlState = typeof error?.code === "string" && /^[0-9A-Z]{5}$/u.test(error.code) ? error.code : undefined;
    const reason = error instanceof BackfillError ? error.message :
        typeof error?.code === "string" && error.code.startsWith("ERR_PARSE_ARGS_") ? "invalid_arguments" : "backfill_failed";
    // Database error messages may include URLs or query parameters. Keep output aggregate-only.
    console.log(JSON.stringify({ ok: false, error: reason, sqlState, ...progress, usage }));
    process.exitCode = 1;
}
