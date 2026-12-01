import { CliError } from './errors'
import { confirm, multiselect, select, text } from './prompts'

import type { Terminal } from './terminal'


interface BaseOption {
  /** one line, shown in --help and as the question when asked */
  description: string
  /** missing → error (or a question, with `ask`) */
  required?: boolean
  /** read this environment variable when the argument is not given */
  env?: string
  /** missing and a person is at the terminal → ask instead of failing; a string replaces the question text */
  ask?: boolean | string
  /** a one-letter flag, e.g. `y` for `-y` */
  short?: string
}

export interface StringOption extends BaseOption {
  type: 'string'
  choices?: readonly string[]
  /** other spellings of a choice: `{ development: 'dev' }` */
  aliases?: Readonly<Record<string, string>>
  default?: string
}

export interface NumberOption extends BaseOption {
  type: 'number'
  default?: number
  min?: number
  max?: number
  integer?: boolean
}

export interface BooleanOption extends BaseOption {
  type: 'boolean'
  default?: boolean
}

export interface ListOption extends BaseOption {
  /** a comma list: `a,b,c` */
  type: 'list'
  choices?: readonly string[]
  aliases?: Readonly<Record<string, string>>
  /** `all` means every choice */
  all?: boolean
  default?: readonly string[]
}

export interface DurationOption extends BaseOption {
  /** a length of time: `500ms`, `10s`, `1m`, `1h` (a bare number is seconds); the value is milliseconds */
  type: 'duration'
  default?: string
  /** the shortest accepted, e.g. `1s` */
  min?: string
}

export type OptionSpec = StringOption | NumberOption | BooleanOption | ListOption | DurationOption

export type OptionSpecs = Readonly<Record<string, OptionSpec>>

type Choices<S> = S extends { choices: ReadonlyArray<infer C> } ? C : string

type ValueOf<S> =
  S extends { type: 'string' } ? Choices<S>
    : S extends { type: 'number' } ? number
      : S extends { type: 'duration' } ? number
      : S extends { type: 'boolean' } ? boolean
        : Array<Choices<S>>

type Definite<S> = S extends { required: true } ? true : S extends { default: unknown } ? true : S extends { type: 'boolean' } ? true : false

/** The resolved, typed values of a command's options. */
export type Values<O extends OptionSpecs> = {
  -readonly [K in keyof O]: Definite<O[K]> extends true ? ValueOf<O[K]> : ValueOf<O[K]> | undefined
}

export interface ParsedArgv {
  /** by normalised name (lowercase, no `-` / `_`) → the raw value, `true` for a bare flag */
  named: Map<string, string | true>
  positional: string[]
}

/** `batchSize`, `batch-size`, `BATCH_SIZE` and `batch_size` all name the same option. */
export function normaliseName(name: string): string {
  return name.toLowerCase().replace(/[-_]/gu, '')
}

/** `--name value`, `--name=value`, `--flag`, `--no-flag`, `-y`, and make-style `NAME=value`. */
export function parseArgv(argv: readonly string[], shorts: Readonly<Record<string, string>> = {}): ParsedArgv {
  const named = new Map<string, string | true>()
  const positional: string[] = []
  // given twice (`--id 1 --id 2`), the values join into a comma list, which a list option reads as both
  const put = (name: string, value: string | true) => {
    const before = named.get(name)
    named.set(name, typeof before === 'string' && before !== '' && typeof value === 'string' && value !== '' ? `${before},${value}` : value)
  }
  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index] ?? ''
    if (token === '--') {
      positional.push(...argv.slice(index + 1))
      break
    }
    const long = /^--(?<name>[^=]+)(?:=(?<value>.*))?$/su.exec(token)
    if (long?.groups) {
      const name = long.groups.name ?? ''
      if (long.groups.value !== undefined) {
        put(normaliseName(name), long.groups.value)
      } else if (name.startsWith('no-')) {
        named.set(normaliseName(name.slice(3)), 'false')
      } else {
        const next = argv[index + 1]
        if (next !== undefined && !next.startsWith('-') && !/^[A-Za-z][\w-]*=/u.test(next)) {
          put(normaliseName(name), next)
          index += 1
        } else {
          named.set(normaliseName(name), true)
        }
      }
      continue
    }
    const short = /^-(?<letters>[A-Za-z]+)$/u.exec(token)
    if (short?.groups) {
      for (const letter of short.groups.letters ?? '') {
        named.set(normaliseName(shorts[letter] ?? letter), true)
      }
      continue
    }
    const assignment = /^(?<name>[A-Za-z][\w-]*)=(?<value>.*)$/su.exec(token)
    if (assignment?.groups) {
      put(normaliseName(assignment.groups.name ?? ''), assignment.groups.value ?? '')
      continue
    }
    positional.push(token)
  }
  return { named, positional }
}

/** How an option is spelled on the command line, for messages: `--stage / STAGE=`. */
export function spelling(key: string): string {
  const kebab = key.replace(/[A-Z]/gu, letter => `-${letter.toLowerCase()}`)
  return `--${kebab} / ${kebab.replace(/-/gu, '_').toUpperCase()}=`
}

function canonical(spec: StringOption | ListOption, value: string): string {
  const lower = value.trim()
  return spec.aliases?.[lower] ?? spec.aliases?.[lower.toLowerCase()] ?? lower
}

function checkChoice(key: string, spec: StringOption | ListOption, value: string): string {
  if (spec.choices && !spec.choices.includes(value)) {
    const all = spec.type === 'list' && spec.all ? ', all' : ''
    throw new CliError(`${spelling(key)}: "${value}" is not one of ${spec.choices.join(', ')}${all}`)
  }
  return value
}

const UNIT_MS = { ms: 1, s: 1000, m: 60_000, h: 3_600_000 } as const

/** `500ms`, `10s`, `1.5m`, `1h`, or a bare number of seconds → milliseconds; undefined when it is not a duration. */
export function parseDuration(text: string): number | undefined {
  const match = /^(?<amount>\d+(?:\.\d+)?)\s*(?<unit>ms|s|m|h)?$/u.exec(text.trim().toLowerCase())
  if (!match?.groups) {
    return undefined
  }
  return Math.round(Number(match.groups.amount) * UNIT_MS[(match.groups.unit ?? 's') as keyof typeof UNIT_MS])
}

/** Milliseconds as the shortest readable duration: 500ms, 10s, 1m, 1.5h. */
export function formatDuration(ms: number): string {
  const [unit, size] = ms >= 3_600_000 ? ['h', 3_600_000] : ms >= 60_000 ? ['m', 60_000] : ms >= 1000 ? ['s', 1000] : ['ms', 1]
  return `${Number((ms / size).toFixed(2))}${unit}`
}

/** Turns a raw value into the option's type, or explains what is wrong. */
export function convert(key: string, spec: OptionSpec, raw: string | true): unknown {
  switch (spec.type) {
    case 'boolean': {
      if (raw === true) {
        return true
      }
      const value = raw.trim().toLowerCase()
      if (['true', 'yes', 'y', '1', 'on'].includes(value)) {
        return true
      }
      if (['false', 'no', 'n', '0', 'off'].includes(value)) {
        return false
      }
      throw new CliError(`${spelling(key)}: "${raw}" is not yes / no`)
    }
    case 'number': {
      const value = raw === true ? Number.NaN : Number(raw)
      if (Number.isNaN(value) || (spec.integer && !Number.isInteger(value))) {
        throw new CliError(`${spelling(key)}: "${String(raw)}" is not ${spec.integer ? 'a whole number' : 'a number'}`)
      }
      if ((spec.min !== undefined && value < spec.min) || (spec.max !== undefined && value > spec.max)) {
        throw new CliError(`${spelling(key)}: ${value} is outside ${spec.min ?? '-∞'}…${spec.max ?? '∞'}`)
      }
      return value
    }
    case 'duration': {
      const value = raw === true ? undefined : parseDuration(raw)
      if (value === undefined) {
        throw new CliError(`${spelling(key)}: "${raw === true ? '' : raw}" is not a duration — e.g. 500ms, 10s, 1m, 1h`)
      }
      const min = spec.min === undefined ? undefined : parseDuration(spec.min)
      if (min !== undefined && value < min) {
        throw new CliError(`${spelling(key)}: ${formatDuration(value)} is shorter than ${formatDuration(min)}`)
      }
      return value
    }
    case 'list': {
      if (raw === true) {
        throw new CliError(`${spelling(key)} needs a value (a comma list)`)
      }
      const items = raw.split(',').map(item => canonical(spec, item)).filter(Boolean)
      const expanded = items.flatMap(item => (spec.all && item.toLowerCase() === 'all' && spec.choices ? [...spec.choices] : [item]))
      return [...new Set(expanded.map(item => checkChoice(key, spec, item)))]
    }
    default: {
      if (raw === true) {
        throw new CliError(`${spelling(key)} needs a value`)
      }
      return checkChoice(key, spec, canonical(spec, raw))
    }
  }
}

/** Asks for a missing option, in the form that fits it. */
async function ask(key: string, spec: OptionSpec, terminal: Terminal): Promise<unknown> {
  const question = typeof spec.ask === 'string' ? spec.ask : spec.description
  switch (spec.type) {
    case 'boolean':
      return await confirm(question, { terminal, default: spec.default ?? false })
    case 'list':
      return spec.choices
        ? await multiselect(question, spec.choices, { terminal, initial: spec.default })
        : convert(key, spec, await text(question, { terminal, validate: value => (value === '' ? 'Give at least one value' : undefined) }))
    case 'number':
      return convert(key, spec, await text(question, { terminal, default: spec.default?.toString(), validate: value => problemOf(key, spec, value) }))
    case 'duration':
      return convert(key, spec, await text(question, { terminal, default: spec.default, placeholder: '10s, 1m, 1h', validate: value => problemOf(key, spec, value) }))
    default:
      return spec.choices
        ? await select(question, spec.choices, { terminal, initial: spec.default })
        : await text(question, { terminal, default: spec.default, validate: value => (spec.required && value === '' ? 'An answer is needed' : undefined) })
  }
}

function problemOf(key: string, spec: OptionSpec, value: string): string | undefined {
  try {
    convert(key, spec, value)
    return undefined
  } catch (err) {
    return err instanceof Error ? err.message : String(err)
  }
}

export interface ResolveOptions {
  env?: NodeJS.ProcessEnv
  terminal: Terminal
}

/**
 * Every option's value: from the command line, else its environment variable, else asked (when `ask` and a person is
 * there), else its default; a required one still missing is an error that names how to pass it. An empty value
 * (`STAGE=`, what make passes for an unset variable) counts as not given.
 */
export async function resolveValues<O extends OptionSpecs>(specs: O, parsed: ParsedArgv, options: ResolveOptions): Promise<Values<O>> {
  const env = options.env ?? process.env
  const known = new Set(Object.keys(specs).map(normaliseName))
  const unknown = [...parsed.named.keys()].filter(name => !known.has(name) && !BUILT_IN.has(name))
  if (unknown.length > 0) {
    throw new CliError(`Unknown argument${unknown.length > 1 ? 's' : ''}: ${unknown.join(', ')} — see --help`)
  }
  const values: Record<string, unknown> = {}
  for (const [key, spec] of Object.entries(specs)) {
    const given = parsed.named.get(normaliseName(key))
    const fromEnv = spec.env ? env[spec.env] : undefined
    const raw = given === '' ? undefined : (given ?? (fromEnv === '' ? undefined : fromEnv))
    if (raw !== undefined) {
      values[key] = convert(key, spec, raw)
    } else if (spec.ask && options.terminal.interactive) {
      // one question at a time, in the order the options are declared
      values[key] = await ask(key, spec, options.terminal)
    } else if (spec.default !== undefined) {
      values[key] = spec.type === 'duration' ? convert(key, spec, spec.default) : Array.isArray(spec.default) ? [...spec.default] : spec.default
    } else if (spec.required) {
      const asked = spec.ask ? ' (there is no terminal to ask in)' : ''
      const choices = describeChoices(spec)
      throw new CliError(`Missing ${spelling(key)}${choices ? ` — ${choices}` : ''}${asked}`)
    } else {
      values[key] = spec.type === 'boolean' ? false : undefined
    }
  }
  return values as Values<O>
}

/** "one of dev, prod" / "a comma list of api, worker, scheduler or all" */
export function describeChoices(spec: OptionSpec): string {
  if (spec.type === 'duration') {
    return `a duration: 500ms, 10s, 1m, 1h${spec.min ? ` (at least ${spec.min})` : ''}`
  }
  if (spec.type !== 'string' && spec.type !== 'list') {
    return ''
  }
  if (!spec.choices) {
    return spec.type === 'list' ? 'a comma list' : ''
  }
  return spec.type === 'list'
    ? `a comma list of ${spec.choices.join(', ')}${spec.all ? ' or all' : ''}`
    : `one of ${spec.choices.join(', ')}`
}

/** Flags every command understands: --help / -h and --yes / -y (skip confirmations, e.g. in CI). */
export const BUILT_IN = new Set(['help', 'h', 'yes', 'y'])
