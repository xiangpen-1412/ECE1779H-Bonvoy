import type { ReactNode } from "react";

export const metadata = { title: "Messages", robots: { index: false } };

export default function MessagesLayout({ children }: { children: ReactNode }) {
    return children;
}
