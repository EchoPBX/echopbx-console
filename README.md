# EchoPBX Console (development UI)

React + TypeScript console using shadcn/ui components, Tailwind CSS, React
Router, and Bun. It includes local login, user and extension assignment
screens, internal extension provisioning, GXW4108 lines and outside calls, pending SIP
trunk configuration, dialplan
view, live gateway status, and a SIP.js browser phone with outbound and
incoming call controls.

The browser receives per-extension SIP credentials only for an extension
assigned to the signed-in user. SIP signaling uses the authenticated EchoPBX
gateway WebSocket proxy; ARI credentials and the private Asterisk WebSocket
URL stay server-side. Browser media is separate and requires a configured
TURN relay. See the [development network matrix](../../dev-environment/README.md#firewall-and-routing-matrix)
for the required paths.

## Run locally

```sh
bun install
bun run dev
```

Open the loopback URL printed by Vite (normally `http://127.0.0.1:5173`). Start
the Go gateway first and configure its local development environment. The
console dev server proxies `/v1` API and WebSocket requests to the gateway.

## Validate

```sh
bun test
bun run build
```

The Bun tests use mocked SIP.js sessions to cover outbound/incoming call
lifecycle, mute, WSS requirements, busy handling, and transport recovery. They
do not prove actual Asterisk Realtime compatibility, WSS interoperability, or
WebRTC media. Validate those only against a disposable Asterisk 24,
PostgreSQL Realtime, and TURN environment; do not test-call the in-use Asterisk VM.
