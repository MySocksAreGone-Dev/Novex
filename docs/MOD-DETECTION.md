# Detecting Novex from a mod

Novex exposes a small, non-secret launcher marker to Minecraft while it is running. A mod can read the Java system property:

```java
boolean launchedByNovex = "novex".equals(System.getProperty("novex.launcher.id"));
```

The Java process also receives this environment variable:

```java
boolean launchedByNovex = "novex".equals(System.getenv("NOVEX_LAUNCHER"));
```

The system property or environment variable is the clearest way to identify the current launch.

Each launch also receives a signed, short-lived activation token through the `novex.launcher.token` system property, the `NOVEX_LAUNCHER_TOKEN` environment variable, and `novex-launcher.json` in the instance game directory (`{"token":"<token>"}`, rewritten on every launch). The token format is specified in [launcher-token.md](launcher-token.md), and verification is described in [mod-verification-guide.md](mod-verification-guide.md). Novex 1.0.1 and 1.0.2 wrote `novex-launcher.json` as `{"id":"novex","schemaVersion":1}`; that marker is no longer written.

The `id` property and environment variable are public compatibility signals, not proof of identity. Users and other launchers can set the same property, environment variable, or file. Do not use them for anti-cheat, access control, authentication, or other security decisions. The marker contains no account, device, or other unique user identifier.
