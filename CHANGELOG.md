# Changelog

## 0.6.3

Replaces 0.6.2, which was withdrawn from npm. The content is the same: no change to the API or to how it
behaves since 0.6.1.

## 0.6.2

No change to the API or to how it behaves: the published JavaScript and type definitions are the same as 0.6.1.

- Built with TypeScript 7.1 and the latest Node 22 types.
- Bug reports, feature requests and questions go through issue forms; pull requests are opened by the
  maintainers only. See `CONTRIBUTING.md`.

## 0.6.1

No change to the code.

- **Renamed to `@cosmiclatte/cli`** (it was `@zoeapp/cli`): change the dependency and the imports. The API is the same.
- Published to the public npm registry: `npm install @cosmiclatte/cli` needs no token and no `.npmrc`. Versions up
  to 0.6.0 stay in GitHub Packages as `@zoeapp/cli`; projects that pinned the `@zoeapp` scope to
  `npm.pkg.github.com` drop that line.
- Released under the MIT licence.

## 0.6.0

No change to the API or to how it behaves: the published JavaScript is the same as 0.5.0.

- Built with TypeScript 7. The type definitions differ only in quote style, and are still accepted by
  TypeScript 5.9 and 6.0.
- The Node types stay on Node 22, the minimum supported version.
- The repository now takes contributions by pull request only, with a code-owner review and CI; see
  `CONTRIBUTING.md` and `SECURITY.md`.

## 0.5.0

- A `duration` option type: `500ms`, `10s`, `1m`, `1h` (a bare number is seconds), answered in milliseconds; `min`
  sets the shortest accepted. `parseDuration` / `formatDuration` are exported.
- `ui.watch(every, render, { title?, signal? })`: runs `render` again every interval until Ctrl-C, clearing the
  screen between runs under a header with the interval and the time; a failed run shows its error and the watch
  goes on.

## 0.4.0

- An option given twice (`--id 1 --id 2`) joins its values into a comma list, so a list option reads both.
- `main(target, { onExit, exit })`: cleanup after the command whatever its outcome (close a database), and an
  optional `process.exit` for scripts whose open handles would keep them alive.
- `ui.table(rows, columns, { maxWidth })` cuts long cells with …; `truncate(text, width)` is exported.
- `environmentOption` no longer takes `protected`: it did nothing. Which environments are confirmed is decided by
  `environmentGuard`.
- README: a reference section for every export and every prompt option.

## 0.3.0

A friendlier look, still plain text with no dependencies:

- Prompts are drawn as cards: `◆ question`, a `│` gutter, coloured rows, key caps in the footer. An answered card
  collapses to `◇ question / │ answer`; a cancelled one shows `■`. The cursor is hidden while a card is live.
- `select`: typing filters the list, and long lists scroll (`maxItems`, default 8). `k`/`j` no longer move (they
  filter); the arrows do.
- `multiselect`: "2 of 3 selected", ◼ / ◻ boxes, and an inline error instead of ignoring enter.
- `confirm` is a Yes / No toggle (←/→, y / n, enter). `text` edits in place, with inline validation and a
  placeholder. New `password` prompt (shows •).
- `confirmDanger` shows the message in a red box.
- `ui`: `intro` / `outro`, `box`, `badge`, `keyValue`, `divider`, bordered tables (numbers aligned right) and a
  spinner for `task`.
- Help pages: coloured sections, aligned options with their details on a second line.
- Without colours (pipes, CI, `NO_COLOR`) everything degrades to plain text, and cards print only their first and
  last frame.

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
