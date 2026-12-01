import { BUILT_IN, describeChoices, parseArgv, resolveValues, spelling } from './args'
import { CancelledError, CliError } from './errors'
import { confirmDanger, select } from './prompts'
import { badge, paint, processTerminal } from './terminal'
import { createUi } from './ui'

import type { OptionSpec, OptionSpecs, Values } from './args'
import type { Terminal } from './terminal'
import type { Ui } from './ui'


/** What a dangerous action needs before it runs: a message, and optionally a word the person must type. */
export interface Guard {
  message: string
  typeToConfirm?: string
}

export interface CommandContext<O extends OptionSpecs> {
  args: Values<O>
  /** the arguments that are not options */
  positional: string[]
  ui: Ui
  terminal: Terminal
}

export interface CommandSpec<O extends OptionSpecs = OptionSpecs> {
  name: string
  description: string
  /** groups the command in a program's help and menu */
  group?: string
  options?: O
  /** shown in --help */
  examples?: readonly string[]
  /**
   * Decides, from the resolved values, whether this run is dangerous (e.g. it targets production). A guard is asked
   * before `run`; `--yes` skips it, and without a terminal it must be given.
   */
  guard?: (args: Values<O>) => Guard | undefined
  run(context: CommandContext<O>): Promise<number | void> | number | void
}

/** Declares a command; the options' types flow into `run`'s `args`. */
export function defineCommand<O extends OptionSpecs>(spec: CommandSpec<O>): CommandSpec<O> {
  return spec
}

export interface ProgramSpec {
  /** how it is invoked, for help: `make zoe`, `npx tool` */
  name: string
  description?: string
  commands: ReadonlyArray<CommandSpec<any>>
}

export interface RunOptions {
  terminal?: Terminal
  env?: NodeJS.ProcessEnv
  /** prefix for usage lines (`make zoe`, `node tool.js`); defaults to the command name */
  invocation?: string
}

/** A help section: a heading, then aligned `name  description` rows (a second, dimmed line for the details). */
function section(terminal: Pick<Terminal, 'color'>, heading: string, rows: ReadonlyArray<readonly [string, string, string?]>): string[] {
  const width = Math.max(...rows.map(([name]) => name.length))
  return [
    '',
    paint(terminal, ['bold', 'cyan'], heading.toUpperCase()),
    ...rows.flatMap(([name, description, details]) => [
      `  ${paint(terminal, 'bold', name.padEnd(width))}   ${description}`.trimEnd(),
      ...(details ? [`  ${' '.repeat(width)}   ${paint(terminal, 'dim', details)}`] : []),
    ]),
  ]
}

/** --help for one command: usage, options with their choices / defaults / env, examples. */
export function formatCommandHelp(spec: CommandSpec<any>, terminal: Pick<Terminal, 'color'>, invocation = spec.name): string {
  const options = Object.entries((spec.options ?? {}) as OptionSpecs).map(([key, option]): [string, string, string?] => {
    const facts = [
      describeChoices(option),
      option.required ? 'required' : '',
      option.default !== undefined ? `default ${Array.isArray(option.default) ? option.default.join(',') : String(option.default)}` : '',
      option.env ? `env ${option.env}` : '',
      option.ask ? 'asked when missing' : '',
    ].filter(Boolean)
    return [spelling(key), option.description, facts.join(' · ') || undefined]
  })
  const lines = [
    `${badge(terminal, invocation)}  ${spec.description}`,
    ...section(terminal, 'Usage', [[`${invocation} [options]`, '']]),
    ...section(terminal, 'Options', [...options, ['--yes / -y', 'skip confirmations (for scripts and CI)'], ['--help / -h', 'this help']]),
  ]
  if (spec.examples?.length) {
    lines.push('', paint(terminal, ['bold', 'cyan'], 'EXAMPLES'), ...spec.examples.map(example => `  ${paint(terminal, 'gray', '$')} ${example}`))
  }
  return `${lines.join('\n')}\n`
}

/** The help of a program: its commands by group. */
export function formatProgramHelp(program: ProgramSpec, terminal: Pick<Terminal, 'color'>): string {
  const groups = new Map<string, Array<CommandSpec<any>>>()
  for (const command of program.commands) {
    const group = command.group ?? 'Commands'
    groups.set(group, [...(groups.get(group) ?? []), command])
  }
  const lines = [
    `${badge(terminal, program.name)}${program.description ? `  ${program.description}` : ''}`,
    ...section(terminal, 'Usage', [[`${program.name} <command> [options]`, paint(terminal, 'dim', 'no command: pick one from a menu')]]),
  ]
  for (const [group, commands] of groups) {
    lines.push(...section(terminal, group, commands.map(command => [command.name, command.description] as const)))
  }
  lines.push('', paint(terminal, 'dim', `${program.name} <command> --help shows a command's options.`))
  return `${lines.join('\n')}\n`
}

/** Prints a failure the way a person can act on it, and answers the exit code. */
function report(err: unknown, ui: Ui): number {
  if (err instanceof CancelledError) {
    ui.warn(err.message)
    return err.exitCode
  }
  if (err instanceof CliError) {
    ui.error(err.message)
    return err.exitCode
  }
  ui.error(err instanceof Error ? (err.stack ?? err.message) : String(err))
  return 1
}

/**
 * Runs one command: --help, then the options (from the command line, the environment, a question or the default),
 * then its guard, then `run`. Answers the exit code; never throws.
 */
export async function runCommand<O extends OptionSpecs>(spec: CommandSpec<O>, argv: readonly string[] = process.argv.slice(2), options: RunOptions = {}): Promise<number> {
  const terminal = options.terminal ?? processTerminal(options.env)
  const ui = createUi(terminal)
  try {
    const shorts = Object.fromEntries(Object.entries((spec.options ?? {}) as Record<string, OptionSpec>).filter(([, option]) => option.short).map(([key, option]) => [option.short as string, key]))
    const parsed = parseArgv(argv, { h: 'help', y: 'yes', ...shorts })
    if (parsed.named.has('help')) {
      terminal.output.write(formatCommandHelp(spec, terminal, options.invocation ?? spec.name))
      return 0
    }
    const args = await resolveValues((spec.options ?? {}) as O, parsed, { env: options.env, terminal })
    const guard = spec.guard?.(args)
    if (guard) {
      const yes = parsed.named.get('yes')
      if (yes === true || yes === 'true') {
        ui.warn(`${guard.message} (confirmed with --yes)`)
      } else if (!terminal.interactive) {
        throw new CliError(`${guard.message} — this needs a confirmation: run it in a terminal, or pass --yes`)
      } else {
        await confirmDanger(guard.message, { terminal, typeToConfirm: guard.typeToConfirm })
      }
    }
    const code = await spec.run({ args, positional: parsed.positional, ui, terminal })
    return typeof code === 'number' ? code : 0
  } catch (err) {
    return report(err, ui)
  }
}

/**
 * Runs a program of commands: the first positional names the command; none → a menu to pick from (or the program's
 * help without a terminal); --help alone → the program's help.
 */
export async function runProgram(program: ProgramSpec, argv: readonly string[] = process.argv.slice(2), options: RunOptions = {}): Promise<number> {
  const terminal = options.terminal ?? processTerminal(options.env)
  const ui = createUi(terminal)
  const first = argv.findIndex(token => !token.startsWith('-') && !/^[A-Za-z][\w-]*=/u.test(token))
  const name = first === -1 ? undefined : argv[first]
  const rest = first === -1 ? [...argv] : [...argv.slice(0, first), ...argv.slice(first + 1)]
  try {
    if (name === undefined) {
      if (rest.some(token => token === '--help' || token === '-h') || !terminal.interactive) {
        terminal.output.write(formatProgramHelp(program, terminal))
        return 0
      }
      ui.intro(program.name, program.description)
      const width = Math.max(...program.commands.map(command => command.name.length))
      const picked = await select('Which command?', program.commands.map(command => ({
        value: command.name,
        label: command.name.padEnd(width),
        hint: `${command.group ? `${command.group} · ` : ''}${command.description}`,
      })), { terminal })
      return await runCommand(program.commands.find(command => command.name === picked) as CommandSpec<any>, rest, { ...options, terminal, invocation: `${program.name} ${picked}` })
    }
    const command = program.commands.find(candidate => candidate.name === name)
    if (!command) {
      throw new CliError(`Unknown command "${name}" — ${program.name} --help lists them`)
    }
    return await runCommand(command, rest, { ...options, terminal, invocation: `${program.name} ${command.name}` })
  } catch (err) {
    return report(err, ui)
  }
}

export interface MainOptions extends RunOptions {
  /** runs after the command, whatever its outcome: close database connections, queues, … */
  onExit?: () => Promise<void> | void
  /** end the process once done (for scripts whose open handles would keep it alive) */
  exit?: boolean
}

/** For a script's last line: runs it, then `onExit`, and sets the process exit code. `BUILT_IN` flags work everywhere. */
export function main(target: CommandSpec<any> | ProgramSpec, options: MainOptions = {}): void {
  const run = 'commands' in target ? runProgram(target, process.argv.slice(2), options) : runCommand(target, process.argv.slice(2), options)
  void run.then(async code => {
    let exitCode = code
    try {
      await options.onExit?.()
    } catch (err) {
      process.stderr.write(`cleanup failed: ${err instanceof Error ? err.message : String(err)}\n`)
      exitCode = exitCode || 1
    }
    process.exitCode = exitCode
    if (options.exit) {
      process.exit(exitCode)
    }
  })
}

export { BUILT_IN }
