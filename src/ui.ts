import { paint, processTerminal } from './terminal'

import type { Terminal } from './terminal'


/** Consistent output: messages to the terminal's output (stderr), data to stdout. */
export interface Ui {
  info(message: string): void
  success(message: string): void
  warn(message: string): void
  error(message: string): void
  /** a dimmed detail line under the previous message */
  detail(message: string): void
  heading(title: string): void
  /** rows as an aligned table; `columns` picks and orders them (default: the first row's keys) */
  table(rows: ReadonlyArray<Readonly<Record<string, unknown>>>, columns?: readonly string[]): void
  /** machine-readable output on stdout: a string as is, anything else as JSON */
  data(value: unknown): void
  /** runs `work`, then prints ✓ or ✗ with how long it took; the error goes on */
  task<T>(label: string, work: () => Promise<T> | T): Promise<T>
}

function cell(value: unknown): string {
  if (value === null || value === undefined) {
    return ''
  }
  if (value instanceof Date) {
    return value.toISOString()
  }
  return typeof value === 'object' ? JSON.stringify(value) : String(value)
}

function duration(ms: number): string {
  return ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`
}

export function createUi(terminal: Terminal = processTerminal()): Ui {
  const write = (line: string) => terminal.output.write(`${line}\n`)
  return {
    info: message => write(`${paint(terminal, 'cyan', 'ℹ')} ${message}`),
    success: message => write(`${paint(terminal, 'green', '✓')} ${message}`),
    warn: message => write(`${paint(terminal, 'yellow', '⚠')}  ${message}`),
    error: message => write(`${paint(terminal, 'red', '✗')} ${message}`),
    detail: message => write(`  ${paint(terminal, 'dim', message)}`),
    heading: title => write(`\n${paint(terminal, 'bold', title)}`),
    table(rows, columns) {
      const keys = columns ?? Object.keys(rows[0] ?? {})
      if (keys.length === 0) {
        return
      }
      const widths = keys.map(key => Math.max(key.length, ...rows.map(row => cell(row[key]).length)))
      const line = (values: readonly string[]) => values.map((value, index) => value.padEnd(widths[index] ?? 0)).join('  ').trimEnd()
      write(paint(terminal, 'bold', line(keys)))
      write(paint(terminal, 'dim', line(widths.map(width => '─'.repeat(width)))))
      rows.forEach(row => write(line(keys.map(key => cell(row[key])))))
    },
    data: value => terminal.data.write(`${typeof value === 'string' ? value : JSON.stringify(value, null, 2)}\n`),
    async task(label, work) {
      const started = Date.now()
      write(`${paint(terminal, 'dim', '…')} ${label}`)
      try {
        const result = await work()
        write(`${paint(terminal, 'green', '✓')} ${label} ${paint(terminal, 'dim', `(${duration(Date.now() - started)})`)}`)
        return result
      } catch (err) {
        write(`${paint(terminal, 'red', '✗')} ${label} ${paint(terminal, 'dim', `(${duration(Date.now() - started)})`)}`)
        throw err
      }
    },
  }
}
