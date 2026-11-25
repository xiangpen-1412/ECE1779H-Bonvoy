"use client"

import React, {useState} from "react";
import {QueryClient, QueryClientProvider} from "@tanstack/react-query";
import {AuthProvider} from "@/component/auth/auth-provider";
import { shouldRetryQuery } from "@/lib/query/query-retry";

export default function Providers({children} : {children: React.ReactNode}) : React.ReactNode {
    const [client] = useState(() => new QueryClient({ defaultOptions: { queries: { retry: (count, error) => shouldRetryQuery(error, count) } } }));
    
    return (
        <QueryClientProvider client={client}>
            <AuthProvider>
                {children}
            </AuthProvider>
        </QueryClientProvider>
    )
}