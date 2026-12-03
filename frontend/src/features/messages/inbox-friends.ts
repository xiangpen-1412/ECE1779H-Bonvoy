/** Keep conversation rows (including their previews) as the single entry for
 * any friend represented in the current inbox, including newly polled pages. */
export function friendsNotInInbox<T extends { id: string }>(
    friends: readonly T[],
    conversations: readonly { participant: { id: string } }[],
): T[] {
    const participants = new Set(conversations.map(conversation => conversation.participant.id.toLowerCase()));
    return friends.filter(person => !participants.has(person.id.toLowerCase()));
}
