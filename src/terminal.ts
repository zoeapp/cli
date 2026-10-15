import type { Readable, Writable } from 'node:stream'


/**
 * Where a command reads keys and writes messages. Messages and prompts go to `output` (stderr by default), so stdout
 * stays clean for data a script may pipe. Inject your own streams in tests.
 */
export interface Terminal {
  input: Readable & { isTTY?: boolean, setRawMode?: (mode: boolean) => unknown }
  output: Writable & { isTTY?: boolean }
  /** stdout, for data (`ui.data`) */
  data: Writable
  /** a person can answer prompts: both ends are a terminal and this is not CI */
  interactive: boolean
  /** ANSI colours are on: a terminal, and neither NO_COLOR nor a dumb TERM */
  color: boolean
}

/** The process's own terminal: stdin, stderr for messages, stdout for data. */
export function processTerminal(env: NodeJS.ProcessEnv = process.env): Terminal {
  const interactive = Boolean(process.stdin.isTTY && process.stderr.isTTY) && !env.CI
  return {
    input: process.stdin,
    output: process.stderr,
    data: process.stdout,
    interactive,
    color: Boolean(process.stderr.isTTY) && env.NO_COLOR === undefined && env.TERM !== 'dumb',
  }
}

const CODES = {
  bold: [1, 22],
  dim: [2, 22],
  red: [31, 39],
  green: [32, 39],
  yellow: [33, 39],
  cyan: [36, 39],
  gray: [90, 39],
} as const

export type Style = keyof typeof CODES

/** Wraps text in an ANSI style when colours are on, otherwise returns it unchanged. */
export function paint(terminal: Pick<Terminal, 'color'>, style: Style, text: string): string {
  if (!terminal.color) {
    return text
  }
  const [open, close] = CODES[style]
  return `\u001B[${open}m${text}\u001B[${close}m`
}
