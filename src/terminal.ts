import type { Readable, Writable } from 'node:stream'


/**
 * Where a command reads keys and writes messages. Messages and prompts go to `output` (stderr by default), so stdout
 * stays clean for data a script may pipe. Inject your own streams in tests.
 */
export interface Terminal {
  input: Readable & { isTTY?: boolean, setRawMode?: (mode: boolean) => unknown }
  output: Writable & { isTTY?: boolean, columns?: number }
  /** stdout, for data (`ui.data`) */
  data: Writable
  /** a person can answer prompts: both ends are a terminal and this is not CI */
  interactive: boolean
  /** ANSI colours and in-place redraws are on: a terminal, and neither NO_COLOR nor a dumb TERM */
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
  italic: [3, 23],
  underline: [4, 24],
  inverse: [7, 27],
  strike: [9, 29],
  black: [30, 39],
  red: [31, 39],
  green: [32, 39],
  yellow: [33, 39],
  blue: [34, 39],
  magenta: [35, 39],
  cyan: [36, 39],
  white: [37, 39],
  gray: [90, 39],
  bgRed: [41, 49],
  bgGreen: [42, 49],
  bgYellow: [43, 49],
  bgBlue: [44, 49],
  bgMagenta: [45, 49],
  bgCyan: [46, 49],
  bgGray: [100, 49],
} as const

export type Style = keyof typeof CODES

/** Wraps text in one or more ANSI styles when colours are on, otherwise returns it unchanged. */
export function paint(terminal: Pick<Terminal, 'color'>, style: Style | readonly Style[], text: string): string {
  if (!terminal.color || text === '') {
    return text
  }
  const styles: readonly Style[] = typeof style === 'string' ? [style] : style
  return styles.reduce((painted, each) => `\u001B[${CODES[each][0]}m${painted}\u001B[${CODES[each][1]}m`, text)
}

// colour and cursor escape codes
const ANSI = new RegExp(`${String.fromCharCode(27)}\\[[0-9;?]*[A-Za-z]`, 'gu')

/** Text without its ANSI codes. */
export function stripAnsi(text: string): string {
  return text.replace(ANSI, '')
}

/** How many columns text takes on screen (ANSI codes take none). */
export function visibleWidth(text: string): number {
  return [...stripAnsi(text)].length
}

/** Shortens text to `width` columns, ending in … when cut (for plain text: ANSI codes would be cut too). */
export function truncate(text: string, width: number): string {
  const characters = [...text]
  return characters.length > width ? `${characters.slice(0, Math.max(0, width - 1)).join('')}…` : text
}

/** The terminal's width, 80 when it cannot tell. */
export function columnsOf(terminal: Terminal): number {
  return terminal.output.columns && terminal.output.columns > 20 ? terminal.output.columns : 80
}

/** The colour of a kind of message: used by boxes, badges and messages alike. */
export type Tone = 'info' | 'success' | 'warning' | 'danger' | 'neutral' | 'accent'

export const TONE: Readonly<Record<Tone, { fg: Style, bg: Style }>> = {
  info: { fg: 'blue', bg: 'bgBlue' },
  success: { fg: 'green', bg: 'bgGreen' },
  warning: { fg: 'yellow', bg: 'bgYellow' },
  danger: { fg: 'red', bg: 'bgRed' },
  neutral: { fg: 'gray', bg: 'bgGray' },
  accent: { fg: 'cyan', bg: 'bgCyan' },
}

/** A label on a coloured background: ` PROD `; `[PROD]` without colours. */
export function badge(terminal: Pick<Terminal, 'color'>, text: string, tone: Tone = 'accent'): string {
  return terminal.color ? paint(terminal, [TONE[tone].bg, 'black', 'bold'], ` ${text} `) : `[${text}]`
}

/** A key cap for hints: ` enter `; `[enter]` without colours. */
export function keyCap(terminal: Pick<Terminal, 'color'>, key: string): string {
  return terminal.color ? paint(terminal, ['bgGray', 'white'], ` ${key} `) : `[${key}]`
}
