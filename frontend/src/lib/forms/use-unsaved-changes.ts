"use client";

import { useEffect } from "react";

export function useUnsavedChanges(dirty: boolean) {
    useEffect(() => {
        if (!dirty) return;
        function beforeUnload(event: BeforeUnloadEvent) {
            event.preventDefault();
            event.returnValue = "";
        }
        function followLink(event: MouseEvent) {
            if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
            const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
            if (!(link instanceof HTMLAnchorElement) || link.target === "_blank" || link.hasAttribute("download")) return;
            const target = new URL(link.href);
            if (target.pathname === location.pathname && target.search === location.search) return;
            if (!window.confirm("Leave this page? You have unsaved changes.")) {
                event.preventDefault();
                event.stopImmediatePropagation();
            }
        }
        window.addEventListener("beforeunload", beforeUnload);
        document.addEventListener("click", followLink, true);
        return () => {
            window.removeEventListener("beforeunload", beforeUnload);
            document.removeEventListener("click", followLink, true);
        };
    }, [dirty]);
}
