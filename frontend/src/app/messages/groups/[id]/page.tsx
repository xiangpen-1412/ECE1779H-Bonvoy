import { GroupMessageThread } from "@/features/messages/messaging";

export default async function GroupConversationPage({ params }: { params: Promise<{ id: string }> }) {
    const { id } = await params;
    return <GroupMessageThread id={id} />;
}
