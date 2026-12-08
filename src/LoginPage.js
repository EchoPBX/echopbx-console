import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { LoginForm } from "@/components/login-form";
import { useEffect, useState } from "react";
export function LoginPage({ onLoginSuccess }) {
    const [provider, setProvider] = useState('loading');
    const loginFailed = new URLSearchParams(window.location.search).get('login') === 'failed';
    useEffect(() => {
        let active = true;
        fetch('/v1/auth/provider', { credentials: 'same-origin', cache: 'no-store' })
            .then(async (response) => {
            if (!response.ok)
                throw new Error('Sign-in is unavailable');
            const body = await response.json();
            if (active)
                setProvider(body.provider === 'keycloak' ? 'keycloak' : body.provider === 'local' ? 'local' : 'unavailable');
        })
            .catch(() => { if (active)
            setProvider('unavailable'); });
        return () => { active = false; };
    }, []);
    return (_jsxs("main", { className: "flex min-h-svh flex-col items-center justify-center gap-6 bg-background p-6 md:p-10", children: [_jsxs("div", { className: "w-full max-w-sm rounded-2xl border border-border/80 bg-card p-7 shadow-sm sm:p-9", children: [_jsxs("div", { className: "mb-7 flex flex-col items-center gap-3 text-center", children: [_jsx("img", { src: "/brand/echopbx-full.png", alt: "EchoPBX", className: "h-24 w-36 object-contain" }), _jsxs("div", { children: [_jsx("p", { className: "text-xs font-semibold uppercase tracking-[0.18em] text-connected", children: "EchoPBX" }), _jsx("h1", { className: "mt-2 text-2xl font-semibold tracking-tight", children: "Welcome back" }), _jsx("p", { className: "mt-2 text-sm text-muted-foreground", children: "Sign in to your company phone system." })] })] }), loginFailed && _jsx("p", { role: "alert", className: "mb-4 rounded-lg border border-fault/30 bg-fault/5 p-3 text-center text-sm text-fault", children: "Sign-in failed. Check your account access or contact your administrator." }), provider === 'keycloak' ? _jsx("a", { href: "/v1/auth/login", className: "flex h-11 w-full items-center justify-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90", children: "Continue with MarioPDev Identity" })
                        : provider === 'local' ? _jsx(LoginForm, { onLoginSuccess: onLoginSuccess })
                            : _jsx("p", { role: "status", className: "rounded-lg border border-border p-3 text-center text-sm text-muted-foreground", children: provider === 'loading' ? 'Checking sign-in…' : 'Sign-in is not configured. Contact your administrator.' })] }), _jsx("p", { className: "text-[11px] text-muted-foreground", children: "Secure sign-in \u00B7 EchoPBX" })] }));
}
