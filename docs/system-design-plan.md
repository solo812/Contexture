# System and hosts plan

**Running design.** The Rust service and React portal run locally or as a single [Compose service](../docker/compose.yaml). The host CLI reads Git, writes JSON in the selected checkout and connects Claude and Codex to the same scoped service. A [classic script](host-embedding-plan.md) can expose a reviewed projection in a host application.

[Build roadmap](../initial-build-md.md) · Phase 1 · [Data stores](data-stores-plan.md)

## Target process layout

The default [JSON service](data-stores-plan.md) uses the selected handbook and private state. Its process can run opt-in advisory tasks. A [sample Compose project](owner-workflow.md#local-example) also starts two demonstration products in one host app. The additional bridges, extensions and hosted consumer below describe a future deployment.

```mermaid
flowchart LR
    Host["Developer host: Git checkouts, browser, CLI and VS Code"]
    Target["Independently running consuming app"]
    Agents["Claude Code / Codex"]
    Service["Loopback Contexture: Axum, React assets and workers"]
    DB["Private event journal and derived indexes"]
    Files["Contexture artifact volume"]
    Customer["Customer MCP service"]
    Host -->|"Scoped adapter for versioned JSON"| Service
    Host --> Target
    Target -->|"Opt-in local blade or extension"| Service
    Agents -->|"stdio bridge to local API"| Service
    Service --> DB
    Service --> Files
    Service -.->|"Explicit safe projection handoff"| Customer
```

- Keep the Rust modules for resolver, handbook storage, service, jobs, CLI and MCP bridge aligned. Use Axum, Tokio, Serde and a versioned JSON adapter. Share inputs, output contracts, redaction and query logic. Run bounded CPU/file parsing away from HTTP request tasks. Keep one service process with a bounded job worker for the pilot.
- Build React/TypeScript portal and embed chunks as local static assets served by Axum. Use one versioned API and a generated or validated TS client. Keep the host-side loader small and framework independent. Serve static chunks under content hashes and version the loader route.
- Deploy on the developer host with Docker Compose under `docker/`. Expose the app only on `127.0.0.1:4780` by default. Validate the registered tree and rebuild local indexes before readiness. The portal reads its local snapshot while the consuming app is stopped.
- The current server mounts only the handbook and private state for writing. For a future source viewer, mount each additional approved source tree read-only at a configured alias. Validate canonical containment and confirm linked-worktree Git directory/object access, including Docker Desktop. Keep host paths private to the registered host-side CLI and VS Code bridge. Connect to a configured local dev app only for opt-in inspection flows that require it. Keep host/network configuration separate from product builds.
- The owner can edit the mounted handbook through the local service. Future source-file authoring should use an explicitly registered editor bridge or narrowly scoped write roots. Local CLI, editor bridge and stdio adapter can run directly on the host. Install browser/IDE extensions as separately versioned packages.

## Build and runtime images

| Artifact | Contents and exposure |
|---|---|
| Build stages | Pinned Rust and Node builder images, dependency lockfiles, compiled Rust executable, compiled React and embed assets. Use the repo root build context with a reviewed `.dockerignore` and explicit copy paths. |
| Contexture app | Non-root binary and static assets. Bind only the selected handbook and private state. Git assessment runs on the host. |
| Handbook | Read a scoped Git snapshot through the host adapter. Keep protected runtime events and backups outside the checkout. |
| Host packages | Current CLI, stdio MCP bridge and versioned Claude/Codex plugin. Plan separate browser and VS Code distributions. Verify on the pilot Mac and publish supported host targets in the handoff. |
| Consuming app | Its ordinary image and dev/prod bundle are unchanged by Contexture packaging. Enable the local integration through a dev template, dev configuration or the operator-installed extension. |

## Running and operating

Follow [onboarding](onboarding.md) for the working launcher, rebuild and Git commands. The local inspector shows bounded page timings. End-to-end diagnostics and automated restore remain future capabilities.

The [design archive](visual-assets-plan.md#design-archive) opens locally without a preview container. Check for loopback port conflicts before launching the service and verify `/health/ready`. A consolidated doctor command for mount, configuration and Git access problems remains a proposal.

Local browser sessions, extension pairing, agent credentials and owner roles are separate capabilities. Validate origins and host headers, use TLS for the compatible local HTTPS embed option, require mutation CSRF protection, and prevent broad filesystem or command execution. Serve schematized local routes. Treat imports as untrusted, including executable content and documents containing instructions.

## Deliver and verify

Record pinned versions after checking target host and client compatibility. Boot with both products stopped, restart and verify persisted state, restore onto a fresh local Compose project, verify journal recovery and linked worktrees, and inspect product artifacts for isolation. Verify an unauthorized remote or browser origin cannot read the local service. [Runtime requirements, CTX-001 and 099–100](acceptance-catalog.md)
