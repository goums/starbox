# ⚔️ Sandbox RTS

Every sandbox/VM you have running, across sandbox providers, as units on a 3D real-time-strategy battlefield.

**Live:** https://goums.github.io/simbox/ · try **demo mode** to see it without any key.

- Each provider has its own unit (Boat → sailboats, Lizard → lizards, Depot → forklifts, Styne → pigs…). Unit size follows vCPU/RAM.
- Click a unit: it talks (Web Speech API, per-provider voice/pitch) and the selection panel shows provider, id, size, state, uptime, region, metadata.
- Bubbles show sleeping / deploying / running (and the current command when the provider exposes it).
- Units are grouped into **bases** by project (label, metadata, repo or shared name prefix); everything else gathers in the Unassigned camp.
- Polls every 20 s; units spawn and despawn with animations.

## Frontend only, on purpose

No backend, no proxy, no analytics. API keys live only in your browser's `localStorage` and are sent only to each provider's own API. **Forget all keys** wipes them. Because it's a static page, a provider's API must send CORS headers for the page to read it: see [`PROVIDERS.md`](PROVIDERS.md) for the probed status of each provider (today only briq and lizard work live; the rest are marked *needs CORS*). An optional "CORS proxy URL" field exists under Advanced, off by default; use only a proxy you run yourself because it will see your keys.

## Develop

```
npm install
npm run dev      # http://localhost:5173
npm run build    # typecheck + production bundle in dist/
```

Add `?demo=1` to skip onboarding, `?seed=N` for a different demo fleet, `?still=1` to freeze demo churn.

Stack: Vite, TypeScript, three.js. Adapters live in `src/adapters/` (one per provider, plain `fetch`).
