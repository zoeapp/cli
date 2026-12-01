import readline from 'node:readline'
import { CancelledError, CliError } from './errors'
import { badge, columnsOf, keyCap, paint, processTerminal, TONE, visibleWidth } from './terminal'

import type { Terminal, Tone } from './terminal'


/** One line of a picker. `label` defaults to the value; `hint` is shown dimmed after it. */
export interface Choice<T extends string = string> {
  value: T
  label?: string
  hint?: string
}

export interface PromptOptions {
  terminal?: Terminal
}

interface Key {
  name?: string
  ctrl?: boolean
  meta?: boolean
  sequence?: string
}

type State = 'active' | 'error' | 'done' | 'cancelled'

export const SYMBOL = {
  active: '◆',
  error: '▲',
  done: '◇',
  cancelled: '■',
  bar: '│',
  end: '└',
  pointer: '›',
  radioOn: '●',
  radioOff: '○',
  boxOn: '◼',
  boxOff: '◻',
} as const

function needsTerminal(terminal: Terminal, question: string): void {
  if (!terminal.interactive) {
    throw new CliError(`${question} — there is no terminal to ask in: pass it as an argument`)
  }
}

function normalise<T extends string>(choices: ReadonlyArray<T | Choice<T>>): Array<Choice<T>> {
  if (choices.length === 0) {
    throw new CliError('A picker needs at least one choice')
  }
  return choices.map(choice => (typeof choice === 'string' ? { value: choice } : choice))
}

/** A printable character typed (not a control or navigation key). */
function typed(key: Key): string | undefined {
  const sequence = key.sequence ?? ''
  if (key.ctrl || key.meta || [...sequence].length !== 1) {
    return undefined
  }
  const code = sequence.codePointAt(0) ?? 0
  return code >= 32 && code !== 127 ? sequence : undefined
}

const isEnter = (key: Key): boolean => key.name === 'return' || key.name === 'enter'
const isUp = (key: Key): boolean => key.name === 'up'
const isDown = (key: Key): boolean => key.name === 'down'

/**
 * A prompt's card, redrawn in place: it remembers how many screen rows it took and replaces them. Without colours
 * (not a terminal, or a test) only the first and the last frame are written, so logs stay readable.
 */
class Frame {
  private rows = 0

  constructor(private readonly terminal: Terminal) {}

  draw(lines: readonly string[], last: boolean): void {
    const { output } = this.terminal
    if (!this.terminal.color) {
      if (this.rows === 0 || last) {
        output.write(`${lines.join('\n')}\n`)
      }
      this.rows = 1
      return
    }
    const width = columnsOf(this.terminal)
    if (this.rows > 0) {
      output.write(`\u001B[${this.rows}A\r\u001B[0J`)
    }
    output.write(`${lines.join('\n')}\n`)
    this.rows = lines.reduce((sum, line) => sum + Math.max(1, Math.ceil(visibleWidth(line) / width)), 0)
  }
}

interface Card {
  question: string
  /** shown dimmed after the question while active: "2 of 3 selected" */
  note?: string
  body: string[]
  /** the key hints, or the problem in the error state */
  footer: string
  /** the answer, once done */
  answer?: string
}

/** Draws a prompt in the card style: the state symbol, the question, a gutter of body lines, a footer. */
function render(terminal: Terminal, state: State, card: Card): string[] {
  const bar = paint(terminal, 'gray', SYMBOL.bar)
  const symbol = {
    active: paint(terminal, 'cyan', SYMBOL.active),
    error: paint(terminal, 'yellow', SYMBOL.error),
    done: paint(terminal, 'green', SYMBOL.done),
    cancelled: paint(terminal, 'red', SYMBOL.cancelled),
  }[state]
  const title = `${symbol}  ${paint(terminal, 'bold', card.question)}`
  if (state === 'done') {
    return [title, `${bar}  ${paint(terminal, 'dim', card.answer ?? '')}`]
  }
  if (state === 'cancelled') {
    return [title, `${bar}  ${paint(terminal, ['strike', 'dim'], 'cancelled')}`]
  }
  const note = card.note ? `  ${paint(terminal, 'dim', card.note)}` : ''
  const end = state === 'error' ? paint(terminal, 'yellow', SYMBOL.end) : paint(terminal, 'gray', SYMBOL.end)
  const footer = state === 'error' ? paint(terminal, 'yellow', card.footer) : card.footer
  return [`${title}${note}`, ...card.body.map(line => `${bar}  ${line}`), `${end}  ${footer}`]
}

/** The key hints line: ` ↑↓  move   enter  choose` */
function hints(terminal: Terminal, pairs: ReadonlyArray<readonly [string, string]>): string {
  return pairs.map(([key, action]) => `${keyCap(terminal, key)} ${paint(terminal, 'dim', action)}`).join('  ')
}

/**
 * Runs one prompt: draws its card, feeds every key to `onKey` until it returns a result, then draws the answered card
 * and restores the terminal (raw mode only on a real terminal; the cursor is hidden while the card is live). Ctrl-C
 * draws the card as cancelled and rejects with CancelledError.
 */
async function prompt<R>(terminal: Terminal, view: (state: State) => Card, onKey: (key: Key) => { result: R } | { error: string } | undefined): Promise<R> {
  const { input, output } = terminal
  const frame = new Frame(terminal)
  readline.emitKeypressEvents(input)
  const raw = Boolean(input.isTTY && input.setRawMode)
  if (raw) {
    input.setRawMode?.(true)
  }
  if (terminal.color) {
    output.write('\u001B[?25l')
  }
  input.resume()
  let state: State = 'active'
  let problem = ''
  const draw = (last = false) => {
    const card = view(state)
    frame.draw(render(terminal, state, state === 'error' ? { ...card, footer: problem } : card), last)
  }
  draw()
  return await new Promise<R>((resolve, reject) => {
    const finish = () => {
      input.off('keypress', listener)
      if (raw) {
        input.setRawMode?.(false)
      }
      if (terminal.color) {
        output.write('\u001B[?25h')
      }
      input.pause()
    }
    const listener = (_text: string | undefined, key: Key | undefined) => {
      const pressed = key ?? {}
      if (pressed.ctrl && pressed.name === 'c') {
        state = 'cancelled'
        draw(true)
        finish()
        reject(new CancelledError())
        return
      }
      const outcome = onKey(pressed)
      if (outcome && 'result' in outcome) {
        state = 'done'
        draw(true)
        finish()
        resolve(outcome.result)
        return
      }
      if (outcome && 'error' in outcome) {
        state = 'error'
        problem = `${SYMBOL.error} ${outcome.error}`
      } else {
        state = 'active'
      }
      draw()
    }
    input.on('keypress', listener)
  })
}

/** The visible slice of a long list, and the "↑ 3 more" / "↓ 2 more" lines around it. */
function windowOf(terminal: Terminal, total: number, cursor: number, size: number): { from: number, to: number, above: string[], below: string[] } {
  if (total <= size) {
    return { from: 0, to: total, above: [], below: [] }
  }
  const from = Math.min(Math.max(0, cursor - Math.floor(size / 2)), total - size)
  const to = from + size
  return {
    from,
    to,
    above: from > 0 ? [paint(terminal, 'dim', `  ↑ ${from} more`)] : [],
    below: to < total ? [paint(terminal, 'dim', `  ↓ ${total - to} more`)] : [],
  }
}

function row<T extends string>(terminal: Terminal, choice: Choice<T>, current: boolean, mark: string): string {
  const pointer = current ? paint(terminal, 'cyan', SYMBOL.pointer) : ' '
  const label = choice.label ?? choice.value
  const text = current ? paint(terminal, ['cyan', 'bold'], label) : label
  const hint = choice.hint ? `  ${paint(terminal, 'dim', choice.hint)}` : ''
  return `${pointer} ${mark} ${text}${hint}`
}

/**
 * Pick exactly one: ↑/↓ move, typing filters the list, backspace edits the filter, enter chooses. Long lists scroll
 * (`maxItems`, default 8).
 */
export async function select<T extends string>(
  question: string,
  choices: ReadonlyArray<T | Choice<T>>,
  options: PromptOptions & { initial?: T, maxItems?: number } = {},
): Promise<T> {
  const terminal = options.terminal ?? processTerminal()
  needsTerminal(terminal, question)
  const list = normalise(choices)
  const size = options.maxItems ?? 8
  let filter = ''
  let cursor = Math.max(0, list.findIndex(choice => choice.value === options.initial))
  const visible = () => {
    const needle = filter.toLowerCase()
    return needle === '' ? list : list.filter(choice => [choice.value, choice.label ?? '', choice.hint ?? ''].some(text => text.toLowerCase().includes(needle)))
  }
  let chosen: Choice<T> | undefined
  const value = await prompt<T>(terminal, () => {
    const shown = visible()
    const slice = windowOf(terminal, shown.length, cursor, size)
    const rows = shown.slice(slice.from, slice.to).map((choice, index) => {
      const current = slice.from + index === cursor
      return row(terminal, choice, current, current ? paint(terminal, 'cyan', SYMBOL.radioOn) : paint(terminal, 'gray', SYMBOL.radioOff))
    })
    const search = filter === '' ? [] : [`${paint(terminal, 'dim', 'filter')} ${paint(terminal, 'cyan', filter)}${paint(terminal, 'dim', shown.length === 0 ? '  no match' : `  ${shown.length} of ${list.length}`)}`]
    return {
      question,
      body: [...search, ...slice.above, ...rows, ...slice.below],
      footer: hints(terminal, [['↑↓', 'move'], ['enter', 'choose'], ['type', 'filter']]),
      answer: chosen?.label ?? chosen?.value,
    }
  }, key => {
    const shown = visible()
    if (isUp(key)) {
      cursor = (cursor + shown.length - 1) % Math.max(1, shown.length)
    } else if (isDown(key)) {
      cursor = (cursor + 1) % Math.max(1, shown.length)
    } else if (isEnter(key)) {
      chosen = shown[cursor]
      return chosen ? { result: chosen.value } : { error: `Nothing matches "${filter}"` }
    } else if (key.name === 'backspace') {
      filter = filter.slice(0, -1)
      cursor = 0
    } else {
      const character = typed(key)
      if (character !== undefined && character !== ' ') {
        filter += character
        cursor = 0
      }
    }
    return undefined
  })
  return value
}

/** Pick one or more: ↑/↓ move, space ticks, `a` ticks or clears all, enter confirms (at least `min`, default 1). */
export async function multiselect<T extends string>(
  question: string,
  choices: ReadonlyArray<T | Choice<T>>,
  options: PromptOptions & { initial?: readonly T[], min?: number, maxItems?: number } = {},
): Promise<T[]> {
  const terminal = options.terminal ?? processTerminal()
  needsTerminal(terminal, question)
  const list = normalise(choices)
  const min = options.min ?? 1
  const size = options.maxItems ?? 8
  const ticked = new Set(list.map((choice, index) => (options.initial?.includes(choice.value) ? index : -1)).filter(index => index >= 0))
  let cursor = 0
  const picked = () => list.filter((_choice, index) => ticked.has(index))
  return await prompt<T[]>(terminal, () => {
    const slice = windowOf(terminal, list.length, cursor, size)
    const rows = list.slice(slice.from, slice.to).map((choice, index) => {
      const at = slice.from + index
      const mark = ticked.has(at) ? paint(terminal, 'green', SYMBOL.boxOn) : paint(terminal, 'gray', SYMBOL.boxOff)
      return row(terminal, choice, at === cursor, mark)
    })
    return {
      question,
      note: `${ticked.size} of ${list.length} selected`,
      body: [...slice.above, ...rows, ...slice.below],
      footer: hints(terminal, [['↑↓', 'move'], ['space', 'select'], ['a', 'all'], ['enter', 'confirm']]),
      answer: picked().map(choice => choice.label ?? choice.value).join(', '),
    }
  }, key => {
    if (isUp(key) || key.name === 'k') {
      cursor = (cursor + list.length - 1) % list.length
    } else if (isDown(key) || key.name === 'j') {
      cursor = (cursor + 1) % list.length
    } else if (key.name === 'space') {
      if (ticked.has(cursor)) {
        ticked.delete(cursor)
      } else {
        ticked.add(cursor)
      }
    } else if (key.name === 'a') {
      if (ticked.size === list.length) {
        ticked.clear()
      } else {
        list.forEach((_choice, index) => ticked.add(index))
      }
    } else if (isEnter(key)) {
      return ticked.size >= min
        ? { result: picked().map(choice => choice.value) }
        : { error: `Select at least ${min} — space ticks the highlighted line` }
    }
    return undefined
  })
}

/** A yes / no toggle: ←/→ (or tab) switch, y / n choose, enter confirms. Starts on the default (no, unless `default: true`). */
export async function confirm(question: string, options: PromptOptions & { default?: boolean, yes?: string, no?: string } = {}): Promise<boolean> {
  const terminal = options.terminal ?? processTerminal()
  needsTerminal(terminal, question)
  const labels = { yes: options.yes ?? 'Yes', no: options.no ?? 'No' }
  let value = options.default ?? false
  const option = (on: boolean, label: string) => (on
    ? `${paint(terminal, 'cyan', SYMBOL.radioOn)} ${paint(terminal, ['cyan', 'bold'], label)}`
    : `${paint(terminal, 'gray', SYMBOL.radioOff)} ${paint(terminal, 'dim', label)}`)
  return await prompt<boolean>(terminal, () => ({
    question,
    body: [`${option(value, labels.yes)} ${paint(terminal, 'gray', '/')} ${option(!value, labels.no)}`],
    footer: hints(terminal, [['←→', 'switch'], ['y/n', 'choose'], ['enter', 'confirm']]),
    answer: value ? labels.yes : labels.no,
  }), key => {
    if (['left', 'right', 'tab', 'h', 'l'].includes(key.name ?? '')) {
      value = !value
    } else if (key.name === 'y') {
      value = true
    } else if (key.name === 'n') {
      value = false
    } else if (isEnter(key)) {
      return { result: value }
    }
    return undefined
  })
}

interface TextOptions extends PromptOptions {
  default?: string
  placeholder?: string
  /** returns a problem to show (and keep asking), or undefined to accept */
  validate?: (value: string) => string | undefined
  /** shows • for every character (secrets); the answer is never echoed */
  mask?: boolean
}

/** Free text on one line: typing edits, backspace deletes, enter submits (validated first). */
export async function text(question: string, options: TextOptions = {}): Promise<string> {
  const terminal = options.terminal ?? processTerminal()
  needsTerminal(terminal, question)
  let value = ''
  const shown = (raw: string) => (options.mask ? '•'.repeat([...raw].length) : raw)
  const final = () => (value === '' && options.default !== undefined ? options.default : value)
  return await prompt<string>(terminal, () => {
    const caret = paint(terminal, 'inverse', ' ')
    const empty = options.placeholder ?? options.default
    const line = value === '' && empty !== undefined
      ? `${caret}${paint(terminal, 'dim', empty)}`
      : `${paint(terminal, 'cyan', shown(value))}${caret}`
    return {
      question,
      body: [line],
      footer: hints(terminal, [['enter', options.default === undefined ? 'submit' : `submit${value === '' ? ' default' : ''}`]]),
      answer: options.mask ? shown(final()) : final(),
    }
  }, key => {
    if (isEnter(key)) {
      const answer = final()
      const problem = options.validate?.(answer)
      return problem === undefined ? { result: answer } : { error: problem }
    }
    if (key.name === 'backspace') {
      value = [...value].slice(0, -1).join('')
    } else {
      const character = typed(key)
      if (character !== undefined) {
        value += character
      }
    }
    return undefined
  })
}

/** A secret: like `text`, but every character shows as •. */
export async function password(question: string, options: Omit<TextOptions, 'mask' | 'default'> = {}): Promise<string> {
  return await text(question, { ...options, mask: true })
}

/** A bordered box of lines in a tone's colour, as wide as its widest line (within the terminal). */
export function drawBox(terminal: Terminal, lines: readonly string[], options: { title?: string, tone?: Tone } = {}): string {
  const color = TONE[options.tone ?? 'neutral'].fg
  const border = (text: string) => paint(terminal, color, text)
  const inner = Math.min(columnsOf(terminal) - 4, Math.max(...lines.map(visibleWidth), options.title ? visibleWidth(options.title) + 2 : 0))
  const title = options.title ? ` ${paint(terminal, [color, 'bold'], options.title)} ` : ''
  const top = `${border('╭─')}${title}${border(`${'─'.repeat(Math.max(0, inner - visibleWidth(title) + 1))}╮`)}`
  const body = lines.map(line => `${border('│')} ${line}${' '.repeat(Math.max(0, inner - visibleWidth(line)))} ${border('│')}`)
  return [top, ...body, border(`╰${'─'.repeat(inner + 2)}╯`)].join('\n')
}

/**
 * The guard before a dangerous action: the message in a red box, then a Yes / No (default No). With `typeToConfirm`,
 * the person must type that exact word (an environment or a resource name), so a reflexive "y" is not enough.
 */
export async function confirmDanger(message: string, options: PromptOptions & { typeToConfirm?: string } = {}): Promise<void> {
  const terminal = options.terminal ?? processTerminal()
  needsTerminal(terminal, message)
  terminal.output.write(`${drawBox(terminal, [message], { title: badge(terminal, 'DANGER', 'danger'), tone: 'danger' })}\n`)
  const refused = () => new CancelledError('Not confirmed — nothing was done.')
  if (options.typeToConfirm) {
    const word = options.typeToConfirm
    const answer = await text(`Type ${word} to continue`, { terminal, placeholder: word })
    if (answer !== word) {
      throw refused()
    }
    return
  }
  if (!await confirm('Are you sure?', { terminal, yes: 'Yes, go ahead', no: 'No, stop' })) {
    throw refused()
  }
}
