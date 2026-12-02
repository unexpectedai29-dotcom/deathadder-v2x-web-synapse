# Project Rules

1. Fetch live, version-exact library docs via Context7 (`ctx7`) before writing code against external APIs.
2. Query the local AST graph (`graphify`) before broad file reads or recursive grep.
3. Prefer local CLI tools (`agent-browser`, `ctx7`) over heavy multi-tool MCP servers.
4. Follow Spec -> Plan -> Red/Green TDD -> Implementation -> Self-Review and never mark a task complete without running typechecks, tests, and `biome`/`oxlint` and reporting exact pass output.
5. Keep edits strictly scoped to the task without inventing unrequested abstractions.
6. For UI work, inspect desktop and mobile viewports (`agent-browser` / Chrome DevTools) and pass `npx impeccable detect src/` cleanly.
7. Never read, print, or commit `.env`, API keys, or credentials, and never install unverified skills or MCP servers without explicit approval.
