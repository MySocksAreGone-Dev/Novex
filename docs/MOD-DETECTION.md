# Detecting Novex from a mod

Novex exposes a small, non-secret launcher marker to Minecraft while it is running. A mod can read the Java system property:

```java
boolean launchedByNovex = "novex".equals(System.getProperty("novex.launcher.id"));
```

The Java process also receives this environment variable:

```java
boolean launchedByNovex = "novex".equals(System.getenv("NOVEX_LAUNCHER"));
```

New instances contain `novex-launcher.json` in the instance root. Novex refreshes this marker when launching existing instances too. Its current schema is:

```json
{"id":"novex","schemaVersion":1}
```

Mods using Fabric can inspect the file under `FabricLoader.getInstance().getGameDir()`. Other loaders can use Minecraft's game directory. The system property or environment variable is the clearest way to identify the current launch; the file identifies an instance created or launched by Novex.

These markers are public compatibility signals, not proof of identity. Users and other launchers can set the same property, environment variable, or file. Do not use them for anti-cheat, access control, authentication, or other security decisions. The marker contains no account, device, or other unique user identifier.
