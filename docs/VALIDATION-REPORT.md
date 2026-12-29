# Novex Client cleanup and validation

## Architecture

Novex remains an Electron, React, Vite and TypeScript Minecraft launcher. Electron main owns Microsoft authentication, game processes, filesystem operations, instance management, Java detection and installation. The renderer calls narrow preload IPC methods. Launcher preferences, instance metadata, logs and playtime records stay on the local computer.

Microsoft sign-in continues through MSAL PKCE, Xbox Live, XSTS and Minecraft Services, with entitlement and profile checks before authenticated play. Explicit Offline / Local Accounts remain available for local play. Modrinth, Minecraft metadata/downloads, Fabric, Forge, NeoForge and Quilt support remain in the launcher.

The Novex social account, chat, friends, remote profiles, cloud instance sharing, Home/admin backend, account MFA, remote cosmetics, supporter store, and in-game social integrations were removed. Supabase and PGlite are no longer dependencies. The Home page uses local content.

## Validation

Run the current checks from this repository:

```sh
npm run typecheck
npm run check:electron
npm test
npm run build
```

The cleanup pass confirmed TypeScript and Electron syntax checks, and the production build completed successfully. ESLint reports zero errors and 18 existing hook warnings. The first test run exposed stale Home backend tests that referenced removed schema files; those tests were removed with the feature. The remaining `tests/supervisor.test.mjs` suite has three failures where stdout/stderr messages are missing at process exit; the other 18 test files pass. This supervisor issue is still unresolved and is not related to backend removal. `scripts/audit-package.mjs` also reports that an existing packaged release has a stale `gameSupervisor.cjs`; release artifacts were not changed.

Live Microsoft sign-in, owned-account launch, Windows packaging, and installed Linux package behavior require manual verification on their target environments. No live backend was contacted or modified during cleanup.

## Security and privacy

Renderer Node integration remains disabled, context isolation and sandboxing remain enabled, IPC is validated, and Minecraft credentials remain in Electron main with OS-backed secure storage where available. No Novex account tokens or Supabase configuration are required. See [SECURITY-AND-OPERATIONS.md](SECURITY-AND-OPERATIONS.md) for operator notes and limits.
