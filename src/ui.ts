import { drawBox } from './prompts'
import { formatDuration } from './args'
import { badge as drawBadge, columnsOf, paint, processTerminal, TONE, truncate, visibleWidth } from './terminal'

import type { Terminal, Tone } from './terminal'


/** Consistent output: messages to the terminal's output (stderr), data to stdout. */
export interface Ui {
  /** opens a session: `┌  tool restart  Restart one or more services` */
  intro(title: string, subtitle?: string): void
  /** closes it: `└  done` */
  outro(message: string, tone?: Tone): void
  info(message: string): void
  success(message: string): void
  warn(message: string): void
  error(message: string): void
  /** a dimmed detail line under the previous message */
  detail(message: string): void
  heading(title: string): void
  /** a horizontal rule across the terminal, with an optional title */
  divider(title?: string): void
  /** lines in a bordered box; `tone` colours the border */
  box(lines: string | readonly string[], options?: { title?: string, tone?: Tone }): void
  /** a coloured label to put in a message: ui.success(`${ui.badge('PROD', 'danger')} restarted`) */
  badge(text: string, tone?: Tone): string
  /** aligned `key  value` lines */
  keyValue(entries: Readonly<Record<string, unknown>>): void
  /**
   * rows as a bordered table; `columns` picks and orders them (default: the first row's keys); numbers align right;
   * `maxWidth` cuts long cells with …
   */
  table(rows: ReadonlyArray<Readonly<Record<string, unknown>>>, columns?: readonly string[], options?: { maxWidth?: number }): void
  /** machine-readable output on stdout: a string as is, anything else as JSON */
  data(value: unknown): void
  /**
   * runs `render` every `every` ms until Ctrl-C (or `signal` aborts): the screen is cleared before each run on a
   * terminal, under a header with the interval and the time; a failed run shows its error and the watch goes on
   */
  watch(every: number, render: () => Promise<void> | void, options?: { title?: string, signal?: AbortSignal }): Promise<void>
  /** runs `work` behind a spinner, then prints ✓ or ✗ with how long it took; the error goes on */
  task<T>(label: string, work: () => Promise<T> | T): Promise<T>
}

const SPINNER = ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏']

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
  const symbol = (tone: Tone, text: string) => paint(terminal, [TONE[tone].fg, 'bold'], text)
  return {
    intro(title, subtitle) {
      write(`${paint(terminal, 'gray', '┌')}  ${drawBadge(terminal, title)}${subtitle ? `  ${paint(terminal, 'dim', subtitle)}` : ''}`)
      write(paint(terminal, 'gray', '│'))
    },
    outro(message, tone = 'success') {
      write(paint(terminal, 'gray', '│'))
      write(`${paint(terminal, 'gray', '└')}  ${paint(terminal, TONE[tone].fg, message)}`)
    },
    info: message => write(`${symbol('info', 'ℹ')} ${message}`),
    success: message => write(`${symbol('success', '✓')} ${message}`),
    warn: message => write(`${symbol('warning', '▲')} ${paint(terminal, 'yellow', message)}`),
    error: message => write(`${symbol('danger', '✗')} ${paint(terminal, 'red', message)}`),
    detail: message => write(`  ${paint(terminal, 'dim', message)}`),
    heading: title => write(`\n${paint(terminal, ['bold', 'underline'], title)}`),
    divider(title) {
      const width = Math.min(columnsOf(terminal), 100)
      const label = title ? ` ${paint(terminal, 'bold', title)} ` : ''
      write(paint(terminal, 'gray', `──${label ? '' : '─'}`) + label + paint(terminal, 'gray', '─'.repeat(Math.max(0, width - visibleWidth(label) - 3))))
    },
    box(lines, options) {
      write(drawBox(terminal, typeof lines === 'string' ? lines.split('\n') : lines, options))
    },
    badge: (text, tone) => drawBadge(terminal, text, tone),
    keyValue(entries) {
      const keys = Object.keys(entries)
      const width = Math.max(0, ...keys.map(key => key.length))
      keys.forEach(key => write(`  ${paint(terminal, 'dim', key.padEnd(width))}  ${cell(entries[key])}`))
    },
    table(rows, columns, options) {
      const keys = columns ?? Object.keys(rows[0] ?? {})
      if (keys.length === 0) {
        return
      }
      const fit = (text: string) => (options?.maxWidth ? truncate(text, options.maxWidth) : text)
      const cells = rows.map(row => keys.map(key => fit(cell(row[key]).replace(/\s+/gu, ' '))))
      const numeric = keys.map((_key, index) => rows.length > 0 && rows.every(row => typeof row[keys[index] ?? ''] === 'number'))
      const widths = keys.map((key, index) => Math.max(visibleWidth(key), ...cells.map(line => visibleWidth(line[index] ?? ''))))
      const pad = (text: string, index: number) => {
        const gap = ' '.repeat(Math.max(0, (widths[index] ?? 0) - visibleWidth(text)))
        return numeric[index] ? `${gap}${text}` : `${text}${gap}`
      }
      const gray = (text: string) => paint(terminal, 'gray', text)
      const rule = (left: string, middle: string, right: string) => gray(`${left}${widths.map(width => '─'.repeat(width + 2)).join(middle)}${right}`)
      const line = (values: readonly string[]) => `${gray('│')} ${values.map(pad).join(` ${gray('│')} `)} ${gray('│')}`
      write(rule('╭', '┬', '╮'))
      write(line(keys.map(key => paint(terminal, ['bold', 'cyan'], key))))
      write(rule('├', '┼', '┤'))
      cells.forEach(values => write(line(values)))
      write(rule('╰', '┴', '╯'))
    },
    async watch(every, render, options = {}) {
      const stopped = new AbortController()
      const stop = () => stopped.abort()
      options.signal?.addEventListener('abort', stop, { once: true })
      process.once('SIGINT', stop)
      const pause = async () => await new Promise<void>(resolve => {
        const done = () => {
          clearTimeout(timer)
          stopped.signal.removeEventListener('abort', done)
          resolve()
        }
        const timer = setTimeout(done, every)
        stopped.signal.addEventListener('abort', done, { once: true })
      })
      try {
        while (!stopped.signal.aborted) {
          if (terminal.color) {
            terminal.output.write('\u001B[2J\u001B[H')
          }
          const title = options.title ? `${paint(terminal, 'bold', options.title)}  ` : ''
          write(`${paint(terminal, 'cyan', '↻')} ${title}${paint(terminal, 'dim', `every ${formatDuration(every)} · ${new Date().toLocaleTimeString()} · Ctrl-C stops`)}`)
          try {
            await render()
          } catch (err) {
            write(`${symbol('danger', '✗')} ${paint(terminal, 'red', err instanceof Error ? err.message : String(err))}`)
          }
          await pause()
        }
      } finally {
        process.off('SIGINT', stop)
        options.signal?.removeEventListener('abort', stop)
      }
    },
    data: value => terminal.data.write(`${typeof value === 'string' ? value : JSON.stringify(value, null, 2)}\n`),
    async task(label, work) {
      const started = Date.now()
      const elapsed = () => paint(terminal, 'dim', `(${duration(Date.now() - started)})`)
      let timer: NodeJS.Timeout | undefined
      if (terminal.color) {
        let frame = 0
        const spin = () => {
          terminal.output.write(`\r\u001B[2K${paint(terminal, 'cyan', SPINNER[frame % SPINNER.length] ?? '')} ${label} ${elapsed()}`)
          frame += 1
        }
        terminal.output.write('\u001B[?25l')
        spin()
        timer = setInterval(spin, 80)
      } else {
        write(`… ${label}`)
      }
      const settle = (ok: boolean) => {
        if (timer) {
          clearInterval(timer)
          terminal.output.write('\r\u001B[2K\u001B[?25h')
        }
        write(`${ok ? symbol('success', '✓') : symbol('danger', '✗')} ${label} ${elapsed()}`)
      }
      try {
        const result = await work()
        settle(true)
        return result
      } catch (err) {
        settle(false)
        throw err
      }
    },
  }
}
