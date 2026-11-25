export const SESSION_INVALID_EVENT = "travel:session-invalid";

export type SessionInvalidDetail = {
    code?: string;
    message?: string;
}

export type listener = (detail: SessionInvalidDetail) => void;

export function publishSessionInvalid(detail: SessionInvalidDetail) {
    if (typeof window === "undefined") return;
    
    const event = new CustomEvent<SessionInvalidDetail>(SESSION_INVALID_EVENT, {detail});
    window.dispatchEvent(event);
}

export function listenSessionInvalid(listener: listener) {
    if (typeof window === "undefined") return;
    
    function handleEvent(event: Event) {
        if (event instanceof CustomEvent && event.type === SESSION_INVALID_EVENT) {
            listener(event.detail);
        }
    }
    
    window.addEventListener(SESSION_INVALID_EVENT, handleEvent);
    
    return () => {
        window.removeEventListener(SESSION_INVALID_EVENT, handleEvent);
    }
}