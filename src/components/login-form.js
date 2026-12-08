import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { ArrowRightIcon } from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldGroup, FieldLabel, } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
export function LoginForm({ onLoginSuccess }) {
    const navigate = useNavigate();
    const [error, setError] = useState("");
    const [submitting, setSubmitting] = useState(false);
    const submit = async (event) => {
        event.preventDefault();
        setError("");
        setSubmitting(true);
        const form = new FormData(event.currentTarget);
        try {
            const response = await fetch('/v1/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin', body: JSON.stringify({ email: form.get('email'), password: form.get('password') }) });
            if (!response.ok)
                throw new Error(response.status === 401 ? 'Email or password is incorrect.' : 'Sign-in is unavailable. Try again shortly.');
            onLoginSuccess();
            navigate('/', { replace: true });
        }
        catch (reason) {
            setError(reason instanceof Error ? reason.message : 'Unable to sign in.');
        }
        finally {
            setSubmitting(false);
        }
    };
    return (_jsxs("div", { className: "flex flex-col gap-7", children: [_jsx("form", { onSubmit: submit, children: _jsxs(FieldGroup, { className: "gap-5", children: [_jsxs(Field, { children: [_jsx(FieldLabel, { htmlFor: "login-email", children: "Email" }), _jsx(Input, { id: "login-email", name: "email", type: "email", autoComplete: "username", placeholder: "you@company.com", required: true })] }), _jsxs(Field, { children: [_jsxs("div", { className: "flex items-center justify-between gap-3", children: [_jsx(FieldLabel, { htmlFor: "login-password", children: "Password" }), _jsx("a", { className: "text-xs font-medium text-connected hover:underline", href: "#forgot-password", children: "Forgot password?" })] }), _jsx(Input, { id: "login-password", name: "password", type: "password", autoComplete: "current-password", placeholder: "Enter your password", required: true })] }), _jsxs(Field, { children: [_jsxs(Button, { type: "submit", disabled: submitting, className: "w-full gap-2", children: [submitting ? 'Signing in…' : 'Sign in', " ", _jsx(ArrowRightIcon, { className: "size-4" })] }), error && _jsx(FieldDescription, { role: "alert", className: "text-center text-fault", children: error })] })] }) }), _jsx("p", { className: "text-center text-xs text-muted-foreground", children: "Need an account? Contact your EchoPBX administrator." })] }));
}
