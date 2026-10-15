# Changelog

## 0.2.0

- The minimum Node.js version is 22, the version zoe-api runs on (it was 18, end-of-life since April 2025). CI tests
  on Node 22 and 24.

## 0.1.0

First release.

- `defineCommand` / `runCommand` / `runProgram` / `main`: commands with typed options, a generated `--help`, guards
  for dangerous runs, exit codes, and a menu when a program is run without a command.
- Options: `string`, `list` (comma lists, `all`), `number`, `boolean`. Choices, aliases, defaults, environment
  variables. Passed as `--name value`, `--name=value` or make-style `NAME=value`. Unknown arguments are refused.
- Prompts: `select`, `multiselect`, `confirm`, `text`, `confirmDanger`. Arrow keys, space and enter; Ctrl-C
  cancels; an error instead of a question when there is no terminal.
- `environmentOption` / `environmentGuard`: the "which environment" option and the confirmation before a protected one.
- `createUi`: `✓ ✗ ⚠ ℹ` messages, tables and timed tasks on stderr; data on stdout; `NO_COLOR` respected.
- No runtime dependencies. CommonJS with type declarations.
