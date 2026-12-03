import { test } from "node:test";
import assert from "node:assert/strict";
import { friendsNotInInbox } from "./inbox-friends.ts";

const chatted = { id: "abc-1", name: "Same display name" };
const newFriend = { id: "abc-2", name: "Same display name" };
const friends = [chatted, newFriend];
const thread = id => ({ participant: { id } });

test("a visible inbox participant is not repeated under Friends", () => {
    assert.deepEqual(friendsNotInInbox(friends, [thread("abc-1")]), [newFriend]);
    assert.deepEqual(friendsNotInInbox(friends, [thread("ABC-1"), thread("abc-2")]), []);
});

test("friends remain available before a thread appears and after unrelated polling", () => {
    assert.deepEqual(friendsNotInInbox(friends, []), friends);
    assert.deepEqual(friendsNotInInbox(friends, [thread("unrelated")]), friends);
    assert.deepEqual(friendsNotInInbox(friends, [thread("unrelated"), thread("abc-2")]), [chatted]);
    assert.deepEqual(friendsNotInInbox([], [thread("abc-1")]), []);
});
