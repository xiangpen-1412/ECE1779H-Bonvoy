"use client";

import {
    createContext,
    Suspense,
    useEffect,
    useState,
    useContext,
    useCallback,
    type ReactNode,
} from "react";
import { usePathname } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";

import { listenSessionInvalid } from "@/lib/session/session-events";
import type { LoginResponse, MeResponse } from "@/features/auth/api/auth-type";
import { runSingleRefreshToken, waitForActiveRefresh } from "@/lib/request/request";
import { clearAccessToken, getAccessToken, getSessionVersion, setAccessToken } from "@/lib/session/access-token";
import { authApi } from "@/features/auth/api/auth-api";
import { pauseConversationPolling, resumeConversationPolling } from "@/features/messages/conversation-poll";

type AuthStatus =
    | "loading"
    | "authenticated"
    | "unauthenticated";

type AuthContextValue = {
    me: MeResponse | null;
    status: AuthStatus;
    
    createSession: (response: LoginResponse) => Promise<void>;
    restoreSession: () => Promise<void>;
    clearSession: () => void;
    getMe: () => Promise<MeResponse>;
    logout: () => Promise<void>;
}

export const AuthContext = createContext<AuthContextValue | null>(null);

function RestoreCustomerSession({ restore }: { restore: () => Promise<void> }) {
    const pathname = usePathname();
    const admin = pathname === "/admin" || pathname.startsWith("/admin/");
    useEffect(() => {
        if (!admin) void restore();
    }, [admin, restore]);
    return null;
}

export function AuthProvider({ children }: { children: ReactNode}): ReactNode {
    const queryClient = useQueryClient();
    const [me, setMe] = useState<MeResponse | null>(null);
    const [status, setStatus] = useState<AuthStatus>("loading");
    
    const getMe = useCallback(async () => {
        const response = await authApi.me();
        setMe(response);
        setStatus("authenticated");
        
        return response;
    }, []);
    
    const clearAccountCache = useCallback(() => {
        const filters = { queryKey: ["account"] };
        void queryClient.cancelQueries(filters);
        queryClient.removeQueries(filters);
        queryClient.getMutationCache().clear();
    }, [queryClient]);

    const resetAuthState = useCallback(() => {
        pauseConversationPolling();
        clearAccountCache();
        setMe(null);
        setStatus("unauthenticated");
    }, [clearAccountCache]);

    const clearSession = useCallback(() => {
        clearAccessToken();
        resetAuthState();
    }, [resetAuthState]);

    const createSession = async (loginResponse: LoginResponse) => {
        pauseConversationPolling();
        setAccessToken(loginResponse.accessToken);
        clearAccountCache();
        const version = getSessionVersion();
        
        try {
            await getMe();
            if (getSessionVersion() === version) resumeConversationPolling();
        } catch (error) {
            if (getSessionVersion() === version) clearSession();
            throw error;
        }
    };
    
    const restoreSession = useCallback(async () => {
        const version = getSessionVersion();
        try {
            if (!getAccessToken()) {
                await runSingleRefreshToken();
            }

            if (getSessionVersion() !== version) return;
            await getMe();
            if (getSessionVersion() === version) resumeConversationPolling();
        } catch {
            if (getSessionVersion() === version) clearSession();
        }
    }, [clearSession, getMe]);
    
    async function logout() {
        pauseConversationPolling();
        try {
            await waitForActiveRefresh();
        } catch {
            // The server can still clear the cookie after a failed refresh.
        }
        const version = getSessionVersion();
        try {
            await authApi.logout();
        } catch (error) {
            if (getSessionVersion() === version && getAccessToken()) resumeConversationPolling();
            throw error;
        }
        if (getSessionVersion() === version) clearSession();
    }
    
    useEffect(() => {
        return listenSessionInvalid(resetAuthState);
    }, [resetAuthState]);
    
    const value: AuthContextValue = {
        me,
        status,
        createSession,
        restoreSession,
        clearSession,
        getMe,
        logout,
    }
    
    return (
        <AuthContext.Provider value={value}>
            <Suspense fallback={null}><RestoreCustomerSession restore={restoreSession} /></Suspense>
            {children}
        </AuthContext.Provider>
    )
}

export function useAuth() {
    const context = useContext(AuthContext);
    
    if (context === null) {
        throw new Error("useAuth must be used within an AuthProvider");
    }
    
    return context;
}
