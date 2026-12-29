# Changelog

## Unreleased — local-first cleanup

- Removed the Novex social account system, friends and chat, remote profiles,
  cloud instance sharing, Home/admin backend, account MFA, remote cosmetics,
  supporter store, related Supabase functions and migrations, and backend-only
  tests and deployment documentation.
- Removed Supabase and PGlite dependencies and their packaged-file entries.
- Kept Microsoft/Minecraft authentication, local account references and
  preferences, instance management, Java and loader support, Modrinth, game
  diagnostics, local playtime recording, and Discord presence.
- Replaced remote Home content with local launcher content and updated the
  privacy and security documentation.
