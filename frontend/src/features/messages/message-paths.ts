export const messagesPath = "/messages";
export const composeMessagePath = (recipientId: string) => messagesPath + "?to=" + encodeURIComponent(recipientId);
export const messageThreadPath = (conversationId: string) => messagesPath + "/" + encodeURIComponent(conversationId);
