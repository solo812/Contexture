# Changelog

## 1.0 (unreleased)

- Install Atlas and the API through npm or a verified release archive. MCP runs in Docker. Agent hooks no longer check for updates.
- Pin team versions, back up JSON data, migrate forward or backward and queue missing context for reanalysis. Stop earlier services before adopting an existing 0.14 handbook. See the [upgrade instructions](README.md#upgrade-or-downgrade).
- Search titles with spelling tolerance and aliases. Refresh Atlas as product knowledge changes.
- New releases use the [Contexture Internal Use License](LICENSE). Previously granted MIT rights remain unchanged.

## [Before the first release](docs/releases.md)

The early development builds introduced a Git-backed product handbook, the local portal, a development inspector and integrations with Codex and Claude Code. [Fieldwork](examples/monorepo/README.md) demonstrates how two applications use the same notification policy.
