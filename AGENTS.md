This is an Expo/React Native mobile application. Prioritize mobile-first patterns, performance, and cross-platform compatibility.

## Expo has changed — do not trust your training data

Expo ships breaking changes every SDK release. APIs you remember are likely renamed, moved, or removed. Before writing any code that touches an Expo, EAS, or React Native API:

1. Read the major version of the `expo` package in `package.json`.
2. Fetch the matching versioned docs: `https://docs.expo.dev/versions/v<major>.0.0/`
3. For anything else, fetch https://docs.expo.dev/llms.txt — an index of all Expo docs with corrections to common LLM misconceptions. Follow its links to the specific page you need; never answer from memory.

## Commands

Use `bunx` instead of `npx` if the project uses bun (`bun.lock` present).

```bash
npx expo install <package>  # ALWAYS use instead of npm/yarn/pnpm/bun add — resolves SDK-compatible versions
npx expo start              # start the dev server
npx expo lint               # lint
npx tsc --noEmit            # typecheck
npx expo-doctor             # diagnose dependency and config issues
npx expo install --fix      # fix incompatible package versions
```

Run lint and typecheck before declaring any task done.

## Navigation & Routing

- Use **Expo Router** for all navigation. Routes live in `src/app/` — every file there is a screen, `_layout.tsx` files define navigators. Keep non-route code (components, hooks, utils) outside `src/app/`.
- Import `Link`, `router`, and `useLocalSearchParams` from `expo-router`.
- Docs: https://docs.expo.dev/router/introduction.md

## Building with EAS

Use EAS to build, sign, and submit the app in the cloud (`eas build`, `eas submit`) and to ship over-the-air updates (`eas update`) — no local Xcode or Android Studio required. Run EAS CLI as `bunx eas-cli <command>` in Bun projects, or `npx eas-cli@latest <command>` otherwise; substitute that for bare `eas` in docs examples.
Docs: https://docs.expo.dev/eas/index.md

## Rules

- If `ios/` and `android/` directories do not exist, they are generated (Continuous Native Generation). Never create or edit them by hand — configure native behavior in `app.json` and config plugins.
- Expo Go only includes its bundled native modules. After adding a library with native code, the app needs a development build: `npx expo run:ios|android` locally, or `eas build --profile development`.
- Prefer recommended Expo modules over third-party libraries, and check your available skills before adding dependencies. Docs: https://docs.expo.dev/versions/latest/index.md

## This project (Outfitbuilder)

- Owner is a German-speaking beginner: user-facing texts and README are in simple German; UI strings live in `src/i18n/de.ts` + `src/i18n/en.ts` (same keys).
- Real AI (Claude) runs only server-side in `src/app/api/stylist+api.ts` → `src/services/ai/claude-stylist.server.ts`; the key comes from `.env` (`ANTHROPIC_API_KEY`). Without a key, `src/services/ai/demo-stylist.ts` answers. Never import `*.server.ts` from client code.
- Products: a planner (Claude or `demoPlan` in `src/services/ai/plan.ts`) produces an `OutfitPlan`; `src/services/products/fulfill.ts` fills it from a `ProductProvider` (`demoProvider` or `sources.server.ts`: `shopify.server.ts` first, keys `SHOPIFY_CLIENT_ID`/`SHOPIFY_CLIENT_SECRET`, then `channel3.server.ts`, key `CHANNEL3_API_KEY`). The AI never invents products. On `ProductSourceError` the API route falls back to demo products with a notice.
- Cut-outs: `scripts/cutout/worker.mjs` (sharp + onnxruntime-node 1.23.2 for Intel Macs, ISNet model) runs as a child process of `src/services/cutout/cutout.server.ts`; `/api/cutout` only accepts images.unsplash.com. Worn demo photos are listed in `NO_CUTOUT` (`src/data/photos.ts`). "Am Model" = `/api/tryon` → FASHN product-to-model (`FASHN_API_KEY`), off without a key.
- Theme: never import a static `colors`; use `makeStyles((colors) => …)` and `useColors()` from `@/theme` (light/dark/system).
- Hard rules are enforced in code after the AI, not only in the prompt: audience (`fitsAudience`, only women/men), whole-outfit and per-item EUR caps (`fitToBudget` in `products/budget.ts`), own wardrobe items stay in every outfit. Chat text overrides the form (`parseBudget`, `detectAudience` in `ai/intent.ts`); the form state is never changed by the chat. Run requests through `normalizeRequest` before using them.
- `*.server.ts` files may only be imported from `src/app/api/*+api.ts`.
- Checks: `npm run typecheck`, `npm run lint`, `npm test`.
