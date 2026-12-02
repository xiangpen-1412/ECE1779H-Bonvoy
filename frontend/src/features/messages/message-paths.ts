export const messagesPath = "/messages";
export const composeMessagePath = (recipientId: string) => messagesPath + "?to=" + encodeURIComponent(recipientId);
export const messageThreadPath = (conversationId: string) => messagesPath + "/" + encodeURIComponent(conversationId);
export const groupThreadPath = (groupId: string) => messagesPath + "/groups/" + encodeURIComponent(groupId);
