import { createHash } from "node:crypto";
import { derivePostTopicKeys, POST_TOPIC_VERSION } from "./post-topics.js";

export function postTopicInputHash(title: string, content: string) {
    return createHash("sha256").update(JSON.stringify([title, content])).digest("hex");
}

export function postTopicMetadata(title: string, content: string) {
    return {
        topicKeys: derivePostTopicKeys(title, content),
        topicVersion: POST_TOPIC_VERSION,
        topicInputHash: postTopicInputHash(title, content),
    };
}
