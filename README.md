# @zoeapp/cli

A small toolkit for friendly command-line tools in Node.js. **No runtime dependencies.**

- **Typed options, declared once.** Parsing, validation with clear errors, and a generated `--help`. They take
  `--stage prod`, `--stage=prod` and make-style `STAGE=prod`, comma lists, `all`, aliases and environment variables.
- **Missing answers are asked, never guessed.** Prompts drawn as cards in colour: a picker you can filter by typing,
  check boxes, a Yes / No toggle, text and passwords. An answered card collapses to one line. Without a terminal (CI)
  a missing answer is an error that says how to pass it.
- **Guards for dangerous runs.** Production (or anything you mark as protected) is confirmed first, in a red danger
  box: a Yes / No (default No), or typing its name. `--yes` confirms in scripts.
- **Consistent output.** `✓ ✗ ▲ ℹ` messages, spinners for tasks, bordered tables, boxes and badges go to stderr; data
  goes to stdout, so pipes stay clean. Without a terminal (or with `NO_COLOR`) it is all plain text.
- **Programs of commands.** `tool <command>` dispatches to the command; with no command and a terminal, you pick one
  from a menu.

```text
$ tool restart
◇  Environment
│  prod
◆  Services to restart  2 of 3 selected
│  › ◼ api
│    ◼ worker
│    ◻ scheduler
└   ↑↓  move   space  select   a  all   enter  confirm

╭─  DANGER  ────────────────────────────╮
│ About to restart api, worker in PROD. │
╰───────────────────────────────────────╯
◇  Are you sure?
│  Yes, go ahead
✓ restart api in prod (1.2 s)
⠹ restart worker in prod (0.4 s)
```

## Install

The package lives in GitHub Packages, private to the `zoeapp` organisation.

1. In the project that uses it, add an `.npmrc` (commit it; it holds no secret):
   ```ini
   @zoeapp:registry=https://npm.pkg.github.com
   ```
2. Give npm a token that can read packages, **outside the repository**:
   - **On your machine:** `npm login --scope=@zoeapp --auth-type=legacy --registry=https://npm.pkg.github.com` with a
     GitHub token that has `read:packages`, or add `//npm.pkg.github.com/:_authToken=<token>` to your user
     `~/.npmrc`. If you use the GitHub CLI: `gh auth refresh -s read:packages`, then
     `echo "//npm.pkg.github.com/:_authToken=$(gh auth token)" >> ~/.npmrc`.
   - **In GitHub Actions:** `actions/setup-node` with `registry-url: https://npm.pkg.github.com`, and
     `NODE_AUTH_TOKEN: ${{ secrets.<a token with read:packages> }}`.
   - **In Docker builds:** pass the token as a build secret, never as a build argument.
3. `npm install @zoeapp/cli`

Node.js 22 or newer (the version zoe-api runs on). It ships CommonJS with type declarations, so it works from TypeScript, `require` and `import`.

## Quick start

```ts
import { defineCommand, environmentGuard, environmentOption, main } from '@zoeapp/cli'

const restart = defineCommand({
  name: 'restart',
  description: 'Restart one or more services',
  options: {
    stage: environmentOption({ environments: ['dev', 'prod'] as const, aliases: { development: 'dev', production: 'prod' } }),
    services: { type: 'list', description: 'Services to restart', choices: ['api', 'worker', 'scheduler'] as const, all: true, required: true, ask: true },
  },
  guard: ({ stage, services }) => environmentGuard(stage, ['prod'], `restart ${services.join(', ')}`),
  async run({ args, ui }) {
    // args.stage: 'dev' | 'prod' · args.services: Array<'api' | 'worker' | 'scheduler'>
    for (const service of args.services) {
      await ui.task(`restart ${service}`, () => restartService(args.stage, service))
    }
  },
})

main(restart)
```

```bash
node restart.js                                   # asks for the environment and the services
node restart.js STAGE=dev SERVICES=api,worker     # no questions
node restart.js --stage prod --services all --yes # production, confirmed up front (scripts / CI)
node restart.js --help
```

A runnable example with two commands and a menu: `npm run example` (see `examples/deploy.js`).

## Options

Declare options as an object. The key is the option's name, and its type decides the value `run` receives.

| `type`    | Value      | Extra settings                                                                                      |
| --------- | ---------- | --------------------------------------------------------------------------------------------------- |
| `string`  | `string`   | `choices` (with `as const` the value is typed as the choices), `aliases`, `default`                 |
| `list`    | `string[]` | a comma list; `choices`, `aliases`, `all: true` (accepts `all` = every choice), `default`           |
| `number`  | `number`   | `integer`, `min`, `max`, `default`                                                                  |
| `boolean` | `boolean`  | `default` (false when not given); `--flag`, `--no-flag`, `FLAG=yes/no`                              |
| `duration`| `number`   | milliseconds from `500ms`, `10s`, `1m`, `1h` (a bare number is seconds); `default` (e.g. `'1s'`), `min` |

Every option also takes:

- `description` (required): the help line, and the question when it's asked.
- `required`: missing is an error.
- `ask`: missing and a person is at the terminal, so ask (a string replaces the question).
- `env`: an environment variable to read when the option isn't given.
- `short`: a one-letter flag, e.g. `y` for `-y`.

**Where a value comes from, in order:** the command line, then the `env` variable, then a question (`ask`, with a
terminal), then the `default`. A `required` option still missing after that is an error naming how to pass it:
`Missing --stage / STAGE= — one of dev, prod`.

**Spelling.** Option `batchSize` can be passed as `--batch-size 50`, `--batch-size=50`, `BATCH_SIZE=50` or
`batch-size=50`. An empty value (`STAGE=`, which is what `make` passes for an unset variable) counts as not given. An
unknown argument is an error, so typos never pass silently. An option given twice (`--id 1 --id 2`) joins into a comma
list, which a `list` option reads as both values.

**Built-in flags** on every command: `--help` / `-h`, and `--yes` / `-y` (confirm guards, for scripts and CI).

## Commands and programs

```ts
defineCommand({ name, description, group?, options?, examples?, guard?, run })
```

- `run({ args, positional, ui, terminal })` returns nothing or an exit code.
- `guard(args)` returns `{ message, typeToConfirm? }` when this run is dangerous, or `undefined`.
  - With a terminal it asks first: yes / no, or the `typeToConfirm` word.
  - `--yes` skips the question.
  - Without a terminal and without `--yes`, the command refuses to run.
- `runCommand(command, argv?, options?)` runs one command and resolves to its exit code (it never throws).
- `runProgram({ name, description, commands }, argv?, options?)`: the first argument names the command. With no command
  and a terminal it shows a menu to pick from; with `--help`, or no terminal, it prints the commands by `group`.
- `main(commandOrProgram, { onExit?, exit? })` runs it and sets `process.exitCode`. Use it as the last line of a
  script; `onExit` runs afterwards whatever happened (close a database connection), `exit: true` ends the process for
  scripts whose open handles would keep it alive.

**Exit codes:**

| Code | Meaning                                                  |
| ---- | -------------------------------------------------------- |
| 0    | success                                                  |
| 1    | a usage error or a failure                               |
| 130  | cancelled (Ctrl-C, or a refused confirmation)            |
| any  | whatever `run` returns, or a `CliError`'s `exitCode`     |

Throw `new CliError('message', code)` for an error the user can fix: it's printed without a stack trace. Any other
error is a bug and is printed with its stack.

## Prompts

You can use the prompts on their own:

```ts
import { confirm, confirmDanger, multiselect, select, text } from '@zoeapp/cli'

const stage = await select('Environment', ['dev', 'prod'])
const services = await multiselect('Services', [{ value: 'api', hint: 'the HTTP API' }, 'worker'], { min: 1 })
const go = await confirm('Continue?', { default: true })
const name = await text('Release name', { placeholder: 'v1.2.3', validate: value => (value.length < 3 ? 'At least 3 letters' : undefined) })
const token = await password('API token')
await confirmDanger('About to drop the cache in PROD.', { typeToConfirm: 'prod' })
```

| Prompt         | Keys                                                                  |
| -------------- | --------------------------------------------------------------------- |
| `select`       | ↑ / ↓ move, typing filters, backspace edits the filter, enter chooses |
| `multiselect`  | ↑ / ↓ move, space ticks, `a` ticks or clears all, enter confirms      |
| `confirm`      | ← / → switch, `y` / `n` choose, enter confirms (starts on the default)|
| `text`         | type, backspace, enter (the default when empty); `validate` errors inline |
| `password`     | like `text`, shown as •                                               |
| all            | Ctrl-C cancels (`CancelledError`, exit 130)                           |

Without a terminal (no TTY, or the `CI` variable set), every prompt throws a `CliError` instead of waiting forever.

## Output

```ts
ui.intro('tool', 'Operator tools')   // ┌  tool  Operator tools
ui.success('deployed')   // ✓ deployed
ui.warn('slow')          // ▲ slow
ui.error('failed')       // ✗ failed
ui.info('note')          // ℹ note
ui.detail('more')        //   more (dimmed)
ui.heading('Status')
ui.table(rows, ['service', 'running'], { maxWidth: 60 })   // bordered, numbers right-aligned, long cells cut with …
ui.box(['3 rows will change'], { title: 'Plan', tone: 'warning' })
ui.keyValue({ stage: 'prod', services: 'api' })
ui.success(`${ui.badge('PROD', 'danger')} restarted`)
ui.divider('Logs')
await ui.watch(10_000, () => showStatus(), { title: 'status' })   // ↻ status  every 10s · 12:00:01 · Ctrl-C stops
ui.outro('All done')
ui.data({ id: 1 })       // JSON on stdout
await ui.task('migrate', () => migrate())   // ⠹ migrate (0.8 s)  →  ✓ migrate (1.4 s) / ✗ migrate (0.2 s)
```

`ui.badge` answers a string to put inside any message. The building blocks are exported too: `badge`, `keyCap`,
`drawBox`, `paint` (ANSI styles, a no-op without colours), `stripAnsi`, `visibleWidth`, `truncate`, `TONE` and `SYMBOL`.

Messages go to **stderr**, data to **stdout**. Colours (and spinners and redrawn cards) are off when stderr isn't a
terminal, or when `NO_COLOR` is set: everything then prints as plain text.

## Reference

Everything else that's exported, for when the high-level pieces aren't enough.

**Prompt options**

| Prompt          | Options                                                                                   |
| --------------- | ----------------------------------------------------------------------------------------- |
| `select`        | `initial` (the value highlighted first), `maxItems` (rows before it scrolls, default 8)  |
| `multiselect`   | `initial` (values ticked first), `min` (default 1), `maxItems`                           |
| `confirm`       | `default` (false), `yes` / `no` (the two labels)                                          |
| `text`          | `default` (taken on an empty enter), `placeholder`, `validate`, `mask`                    |
| `password`      | `placeholder`, `validate`                                                                 |
| `confirmDanger` | `typeToConfirm` (the word to type instead of a Yes / No)                                  |
| all             | `terminal` (where to ask; default `processTerminal()`)                                    |

**Environments.** `environmentOption({ environments, aliases?, description? })` builds the required, asked-when-missing
option; which environments need a confirmation is decided by the guard:
`environmentGuard(environment, ['prod'], 'restart the API', { typeToConfirm: true })`.

**Terminal and output**

- `processTerminal(env?)`: the process's own terminal (stdin, stderr for messages, stdout for data), with
  `interactive` and `color` worked out from TTYs, `CI`, `NO_COLOR` and `TERM`.
- `createUi(terminal?)`: the `ui` a command's `run` receives, for use outside a command.
- `columnsOf(terminal)`: its width (80 when unknown).

**Arguments, for custom parsing**

- `parseArgv(argv, shorts?)`: `{ named, positional }` from `--name value`, `--name=value`, `-y`, `NAME=value`.
- `resolveValues(specs, parsed, { terminal, env? })`: the typed values, asking or failing as `runCommand` does.
- `convert(key, spec, raw)`: one raw value to its type, or a `CliError`.
- `normaliseName`, `spelling`, `describeChoices`: how names are matched and shown.
- `parseDuration('10s')` → `10000`, `formatDuration(90000)` → `1.5m`.
- `BUILT_IN`: the flags every command accepts (`help`, `h`, `yes`, `y`).

**Help text.** `formatCommandHelp(command, terminal, invocation?)` and `formatProgramHelp(program, terminal)` return
what `--help` prints.

## Testing your commands

Every function takes a `terminal`, so tests can feed keys and read what was printed:

```ts
import { PassThrough, Writable } from 'node:stream'
import { runCommand } from '@zoeapp/cli'

const input = new PassThrough()
let printed = ''
const output = new Writable({ write: (chunk, _e, done) => { printed += chunk; done() } })
const terminal = { input, output, data: output, interactive: true, color: false }

setTimeout(() => input.write('\u001B[B'), 5)   // ↓
setTimeout(() => input.write('\r'), 10)        // enter
const code = await runCommand(restart, ['SERVICES=api'], { terminal, env: {} })
```

With `color: false` a prompt card prints only its first and its last frame (no in-place redraws), so `printed` is
plain, readable text to assert on, e.g. `◇  Services to restart\n│  api`.

## Developing

```bash
npm ci
npm test          # type-check the tests, then node:test (no test framework dependency)
npm run typecheck
npm run build     # dist/
npm run example
```

**CI** (`.github/workflows/ci.yml`), on every push to `master` and every pull request:
- tests and the build on Node 22 (the minimum) and 24 (the current LTS);
- a check that the package has no runtime dependencies and publishes only `dist/`, README and CHANGELOG;
- `npm audit --audit-level=high` and `npm audit signatures`.

Dependabot keeps npm and the GitHub Actions up to date.

## Releasing

1. Update `CHANGELOG.md` (a `## X.Y.Z` section) and the version: `npm version X.Y.Z --no-git-tag-version`.
2. Merge to `master`, then tag: `git tag vX.Y.Z && git push origin vX.Y.Z`.
3. The **Publish** workflow checks the tag matches `package.json`, runs the audit, the type-check, the tests and the
   build, publishes to GitHub Packages and creates a GitHub release from the CHANGELOG section.

Versions follow [semver](https://semver.org/). Before 1.0 a minor version may change the API.

## Author

Valeh Asadli
