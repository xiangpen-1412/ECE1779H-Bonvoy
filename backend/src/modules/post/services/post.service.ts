import { AppError } from "../../../common/errors/app-error.js";
import { Prisma } from "../../../generated/prisma/client.js";
import { prisma } from "../../../lib/prisma.js";
import { galleryImages, imageMetadata } from "./post-gallery.service.js";
import { cleanupImageObject } from "../../../lib/spaces.js";

import {
    prepareDestination,
    resolveDestination,
} from "../../destination/services/resolve-destination.service.js";
import { postTopicMetadata } from "../post-topic-write.js";
import { POST_TOPIC_VERSION } from "../post-topics.js";
import { extractPostTags } from "../post-tags.js";
import {
    matchesTravelGeography, matchesTravelSupplement, planTravelSupplement, supplementTravelPage, travelSearchCandidateLimit,
    travelSupplementEvidence, travelTagVariants,
} from "../../search/travel-search.js";

import type {
    PostCreateInput,
    PostListInput,
    PostUpdateInput,
} from "../schemas/post.schemas.js";

export const postSelect = {
    id: true,
    title: true,
    content: true,
    tags: true,
    imageKey: true,
    imageMimeType: true,
    imageSize: true,
    additionalImages: true,
    authorId: true,
    destinationId: true,
    _count: { select: { likes: true } },
    createdAt: true,
    updatedAt: true,
    author: {
        select: {
            id: true,
            userProfiles: {
                select: {
                    firstName: true,
                    lastName: true,
                },
            },
        },
    },
    destination: {
        select: {
            id: true,
            slug: true,
            name: true,
            country: true,
            subtitle: true,
            attribution: true,
        },
    },
} satisfies Prisma.PostSelect;

type SelectedPost = Prisma.PostGetPayload<{
    select: typeof postSelect;
}>;
type TopicSearchPost = SelectedPost & { topicKeys?: string[]; topicVersion?: number };

function toPostResponse(post: SelectedPost) {
    return {
        id: post.id,
        title: post.title,
        content: post.content,
        tags: post.tags,
        likeCount: post._count.likes,
        image: post.imageKey ? {
            mimeType: post.imageMimeType,
            size: post.imageSize,
        } : null,
        photos: galleryImages(post.additionalImages).map(imageMetadata),
        authorId: post.authorId,
        destinationId: post.destinationId,
        createdAt: post.createdAt,
        updatedAt: post.updatedAt,
        author: {
            id: post.author.id,
            firstName: post.author.userProfiles?.firstName ?? null,
            lastName: post.author.userProfiles?.lastName ?? null,
        },
        destination: post.destination,
    };
}

export function toPostListItem(post: SelectedPost) {
    const { content, photos: _photos, ...item } = toPostResponse(post);
    return { ...item, excerpt: content.slice(0, 200) };
}

export async function createPost(
    authorId: string,
    input: PostCreateInput,
) {
    if (input.destinationId) {
        await requireDestination(input.destinationId);
    }

    const place = input.placeId ? await prepareDestination(input.placeId) : undefined;
    const tags = [...new Set([...extractPostTags(input.content), ...input.tags])];
    const topicMetadata = postTopicMetadata(input.title, input.content);

    try {
        const post = await prisma.$transaction(async (tx) => {
            const destinationId = place ? await resolveDestination(tx, place) : input.destinationId;

            return tx.post.create({
                data: {
                    authorId,
                    destinationId,
                    title: input.title,
                    content: input.content,
                    tags,
                    ...topicMetadata,
                },
                select: postSelect,
            });
        });

        return toPostResponse(post);
    } catch (error) {
        throw mapPostWriteError(error);
    }
}

export async function getPosts(input: PostListInput) {
    const where: Prisma.PostWhereInput = { suspendedAt: null };

    if (input.q) {
        where.OR = [
            {
                title: {
                    contains: input.q,
                    mode: "insensitive",
                },
            },
            {
                content: {
                    contains: input.q,
                    mode: "insensitive",
                },
            },
        ];
    }

    if (input.destinationId) {
        where.destinationId = input.destinationId;
    }

    if (input.authorId) {
        where.authorId = input.authorId;
    }

    if (input.tag) {
        where.tags = {
            has: input.tag,
        };
    }

    const listing = {
        select: postSelect,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    } satisfies Prisma.PostFindManyArgs;

    const plan = input.q ? planTravelSupplement(input.q) : null;
    const result = await prisma.$transaction(async tx => {
        const [items, total] = await Promise.all([
            tx.post.findMany({ ...listing, where, skip: (input.page - 1) * input.pageSize, take: input.pageSize }),
            tx.post.count({ where }),
        ]);
        const native = { items, total, page: input.page, pageSize: input.pageSize };
        if (!plan) return native;

        const { terms, tags } = travelSupplementEvidence(plan);
        const indexed = "topic" in plan && process.env.BONVOY_POST_TOPIC_INDEX !== "false" ? plan : null;
        const textEvidence: Prisma.PostWhereInput[] = terms.flatMap(term => {
            const contains = { contains: term, mode: Prisma.QueryMode.insensitive };
            return plan.append ? [{ title: contains }, { content: contains }] : [{ title: contains }];
        });
        const tagged = { tags: { hasSome: tags } };
        const evidence: Prisma.PostWhereInput[] = indexed ? [
            { topicVersion: POST_TOPIC_VERSION, topicKeys: { has: indexed.topic.key } },
            tagged,
            { topicVersion: { not: POST_TOPIC_VERSION }, OR: textEvidence },
        ] : [tagged, ...textEvidence];
        const supplemental: Prisma.PostWhereInput = { ...where,
            ...(input.tag && plan.append ? { tags: { hasSome: travelTagVariants([input.tag]) } } : {}), OR: evidence,
        };
        const supplementalListing = indexed ? { ...listing, select: { ...postSelect, topicVersion: true, topicKeys: true } } : listing;
        const manualTopicTags = new Set(tags);
        return supplementTravelPage<TopicSearchPost>(native, {
            append: plan.append,
            candidates: cursor => tx.post.findMany({ ...supplementalListing, where: supplemental,
                take: travelSearchCandidateLimit, ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}) }),
            nativeIds: ids => tx.post.findMany({ where: { ...where, id: { in: ids } }, select: { id: true } }),
            matches: post => {
                if (indexed && post.topicVersion === POST_TOPIC_VERSION) {
                    if (post.topicKeys?.includes(indexed.topic.key)) return matchesTravelGeography(indexed, post.destination);
                    // Keep explicit manual tag search separate from automatic topic evidence.
                    if (!post.tags.some(tag => manualTopicTags.has(tag))) return false;
                }
                return matchesTravelSupplement(plan, post.destination, post.tags, post.title, post.content, "story");
            },
        });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
    return { ...result, items: result.items.map(toPostListItem) };
}

export async function getPost(postId: string) {
    const post = await prisma.post.findUnique({
        where: {
            id: postId,
            suspendedAt: null,
        },
        select: postSelect,
    });

    if (!post) {
        throw postNotFound();
    }

    return toPostResponse(post);
}

export async function updatePost(
    postId: string,
    authorId: string,
    input: PostUpdateInput,
) {
    const current = await requirePostAuthor(postId, authorId);

    if (input.destinationId) {
        await requireDestination(input.destinationId);
    }

    const place = input.placeId ? await prepareDestination(input.placeId) : undefined;
    const where: Prisma.PostWhereUniqueInput = { id: postId, authorId, title: current.title, content: current.content };
    let tags: string[] | undefined;

    if (input.content !== undefined || input.tags !== undefined) {
        // Keep separately supplied legacy tags when only the text is edited.
        const previousHashtags = new Set(extractPostTags(current.content));
        const legacyTags = input.tags ?? current.tags.filter((tag) => !previousHashtags.has(tag));
        tags = [...new Set([...extractPostTags(input.content ?? current.content), ...legacyTags])];

        where.tags = { equals: current.tags };
    }
    const topicMetadata = postTopicMetadata(input.title ?? current.title, input.content ?? current.content);

    try {
        const post = await prisma.$transaction(async (tx) => {
            let destinationId = input.destinationId;

            if (place) {
                destinationId = await resolveDestination(tx, place);
            } else if (input.placeId === null) {
                destinationId = null;
            }

            return tx.post.update({
                where,
                data: {
                    destinationId,
                    title: input.title,
                    content: input.content,
                    tags,
                    ...topicMetadata,
                },
                select: postSelect,
            });
        });

        return toPostResponse(post);
    } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError &&
            error.code === "P2025") {
            await requireExistingPost(postId);

            throw new AppError({
                statusCode: 409,
                code: "POST_CHANGED",
                message: "The post changed during editing. Reload and try again.",
            });
        }

        throw mapPostWriteError(error);
    }
}

export async function deletePost(
    postId: string,
    authorId: string,
    requestId?: string,
) {
    await requirePostAuthor(postId, authorId);

    let deletedPost;

    try {
        deletedPost = await prisma.post.delete({
            where: {
                id: postId,
                authorId,
            },
            select: {
                imageKey: true,
                additionalImages: true,
            },
        });
    } catch (error) {
        throw mapPostWriteError(error);
    }

    if (deletedPost.imageKey) {
        await cleanupImageObject(deletedPost.imageKey, requestId);
    }

    const additionalImages = deletedPost.additionalImages as { key: string }[];
    await Promise.all(additionalImages.map(image => cleanupImageObject(image.key, requestId)));

    return {
        result: "POST_DELETED",
    };
}

async function requireDestination(destinationId: string): Promise<void> {
    const destination = await prisma.destination.findUnique({
        where: {
            id: destinationId,
        },
        select: {
            id: true,
        },
    });

    if (!destination) {
        throw new AppError({
            statusCode: 404,
            code: "DESTINATION_NOT_FOUND",
            message: "Destination not found.",
        });
    }
}

async function requirePostAuthor(
    postId: string,
    authorId: string,
) {
    const post = await prisma.post.findUnique({
        where: {
            id: postId,
        },
        select: {
            authorId: true,
            title: true,
            content: true,
            tags: true,
        },
    });

    if (!post) {
        throw postNotFound();
    }

    if (post.authorId !== authorId) {
        throw new AppError({
            statusCode: 403,
            code: "POST_ACCESS_DENIED",
            message: "You can only modify your own posts.",
        });
    }

    return post;
}

export async function requireExistingPost(postId: string): Promise<void> {
    const post = await prisma.post.findUnique({
        where: { id: postId, suspendedAt: null },
        select: { id: true },
    });

    if (!post) {
        throw postNotFound();
    }
}

export function postNotFound(): AppError {
    return new AppError({
        statusCode: 404,
        code: "POST_NOT_FOUND",
        message: "Post not found.",
    });
}

export function mapPostWriteError(error: unknown): unknown {
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
        if (error.code === "P2025") {
            return postNotFound();
        }

        if (error.code === "P2003") {
            return new AppError({
                statusCode: 409,
                code: "POST_REFERENCE_CONFLICT",
                message: "A related record changed or prevents this operation.",
            });
        }
    }

    return error;
}
