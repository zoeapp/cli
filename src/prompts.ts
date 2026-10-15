import readline from 'node:readline'
import { CancelledError, CliError } from './errors'
import { paint, processTerminal } from './terminal'

import type { Terminal } from './terminal'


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
  sequence?: string
}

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

/**
 * Runs a key loop on the terminal: renders, feeds every key to `onKey` until it returns a result, then restores the
 * terminal. Raw mode only when the input is a real terminal (tests feed a plain stream).
 */
async function keyLoop<R>(terminal: Terminal, render: (first: boolean) => void, onKey: (key: Key) => R | undefined): Promise<R> {
  const { input } = terminal
  readline.emitKeypressEvents(input)
  const raw = Boolean(input.isTTY && input.setRawMode)
  if (raw) {
    input.setRawMode?.(true)
  }
  input.resume()
  render(true)
  return await new Promise<R>((resolve, reject) => {
    const finish = () => {
      input.off('keypress', listener)
      if (raw) {
        input.setRawMode?.(false)
      }
      input.pause()
    }
    const listener = (_text: string | undefined, key: Key | undefined) => {
      const pressed = key ?? {}
      if (pressed.ctrl && pressed.name === 'c') {
        finish()
        reject(new CancelledError())
        return
      }
      const result = onKey(pressed)
      if (result !== undefined) {
        finish()
        resolve(result)
        return
      }
      render(false)
    }
    input.on('keypress', listener)
  })
}

/** Draws a list of choices; `mark` decides the symbol in front of each. Redraws in place after the first time. */
function drawList<T extends string>(terminal: Terminal, choices: Array<Choice<T>>, cursor: number, mark: (index: number) => string, first: boolean): void {
  const { output } = terminal
  if (!first && terminal.color) {
    output.write(`\u001B[${choices.length}A`)
  }
  choices.forEach((choice, index) => {
    const pointer = index === cursor ? paint(terminal, 'cyan', '❯') : ' '
    const label = index === cursor ? paint(terminal, 'cyan', choice.label ?? choice.value) : (choice.label ?? choice.value)
    const hint = choice.hint ? ` ${paint(terminal, 'dim', choice.hint)}` : ''
    output.write(`${terminal.color ? '\u001B[2K' : ''}${pointer} ${mark(index)} ${label}${hint}\n`)
  })
}

function header(terminal: Terminal, question: string, keys: string): void {
  terminal.output.write(`${paint(terminal, 'bold', `? ${question}`)}  ${paint(terminal, 'dim', `(${keys})`)}\n`)
}

function answered(terminal: Terminal, question: string, answer: string): void {
  terminal.output.write(`${paint(terminal, 'green', '✔')} ${question} ${paint(terminal, 'dim', '·')} ${paint(terminal, 'cyan', answer)}\n`)
}

/** Pick exactly one: ↑/↓ (or k/j) move, enter chooses. */
export async function select<T extends string>(question: string, choices: ReadonlyArray<T | Choice<T>>, options: PromptOptions & { initial?: T } = {}): Promise<T> {
  const terminal = options.terminal ?? processTerminal()
  needsTerminal(terminal, question)
  const list = normalise(choices)
  let cursor = Math.max(0, list.findIndex(choice => choice.value === options.initial))
  header(terminal, question, '↑/↓ move · enter choose')
  const value = await keyLoop(terminal, first => drawList(terminal, list, cursor, index => (index === cursor ? '●' : '○'), first), key => {
    if (key.name === 'up' || key.name === 'k') {
      cursor = (cursor + list.length - 1) % list.length
    } else if (key.name === 'down' || key.name === 'j') {
      cursor = (cursor + 1) % list.length
    } else if (key.name === 'return' || key.name === 'enter') {
      return list[cursor]?.value
    }
    return undefined
  })
  answered(terminal, question, value)
  return value
}

/** Pick one or more: ↑/↓ move, space ticks, `a` ticks or clears all, enter confirms (at least `min`, default 1). */
export async function multiselect<T extends string>(
  question: string,
  choices: ReadonlyArray<T | Choice<T>>,
  options: PromptOptions & { initial?: readonly T[], min?: number } = {},
): Promise<T[]> {
  const terminal = options.terminal ?? processTerminal()
  needsTerminal(terminal, question)
  const list = normalise(choices)
  const min = options.min ?? 1
  const ticked = new Set(list.map((choice, index) => (options.initial?.includes(choice.value) ? index : -1)).filter(index => index >= 0))
  let cursor = 0
  header(terminal, question, '↑/↓ move · space tick · a all · enter confirm')
  const values = await keyLoop(terminal, first => drawList(terminal, list, cursor, index => (ticked.has(index) ? paint(terminal, 'green', '◉') : '◯'), first), key => {
    if (key.name === 'up' || key.name === 'k') {
      cursor = (cursor + list.length - 1) % list.length
    } else if (key.name === 'down' || key.name === 'j') {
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
    } else if ((key.name === 'return' || key.name === 'enter') && ticked.size >= min) {
      return list.filter((_choice, index) => ticked.has(index)).map(choice => choice.value)
    }
    return undefined
  })
  answered(terminal, question, values.join(', '))
  return values
}

/** Asks one line of text (a line-based question, so it works the same in raw-less environments). */
async function askLine(terminal: Terminal, prompt: string): Promise<string> {
  const rl = readline.createInterface({ input: terminal.input, output: terminal.output, terminal: false })
  return await new Promise<string>((resolve, reject) => {
    rl.once('SIGINT', () => {
      rl.close()
      reject(new CancelledError())
    })
    rl.question(prompt, answer => {
      rl.close()
      resolve(answer)
    })
  })
}

/** A yes / no question. Enter alone takes the default (no, unless `default: true`). */
export async function confirm(question: string, options: PromptOptions & { default?: boolean } = {}): Promise<boolean> {
  const terminal = options.terminal ?? processTerminal()
  needsTerminal(terminal, question)
  const fallback = options.default ?? false
  const answer = (await askLine(terminal, `${paint(terminal, 'bold', `? ${question}`)} ${paint(terminal, 'dim', fallback ? '[Y/n]' : '[y/N]')} `)).trim().toLowerCase()
  if (answer === '') {
    return fallback
  }
  return answer === 'y' || answer === 'yes'
}

/** Free text. `validate` returns an error message to ask again, or undefined to accept. */
export async function text(
  question: string,
  options: PromptOptions & { default?: string, validate?: (value: string) => string | undefined } = {},
): Promise<string> {
  const terminal = options.terminal ?? processTerminal()
  needsTerminal(terminal, question)
  const suffix = options.default === undefined ? '' : ` ${paint(terminal, 'dim', `(${options.default})`)}`
  for (;;) {
    // one line at a time on purpose: the answer decides whether to ask again
    const raw = (await askLine(terminal, `${paint(terminal, 'bold', `? ${question}`)}${suffix} `)).trim()
    const value = raw === '' && options.default !== undefined ? options.default : raw
    const problem = options.validate?.(value)
    if (problem === undefined) {
      return value
    }
    terminal.output.write(`${paint(terminal, 'red', '✗')} ${problem}\n`)
  }
}

/**
 * The guard before a dangerous action. Plain: a yes / no question, refused means cancelled. With `typeToConfirm`, the
 * person must type that exact word (an environment or a resource name), so a reflexive "y" is not enough.
 */
export async function confirmDanger(message: string, options: PromptOptions & { typeToConfirm?: string } = {}): Promise<void> {
  const terminal = options.terminal ?? processTerminal()
  needsTerminal(terminal, message)
  terminal.output.write(`${paint(terminal, 'yellow', '⚠')}  ${message}\n`)
  if (options.typeToConfirm) {
    const typed = (await askLine(terminal, `${paint(terminal, 'bold', `? Type ${paint(terminal, 'cyan', options.typeToConfirm)} to continue:`)} `)).trim()
    if (typed !== options.typeToConfirm) {
      throw new CancelledError('Not confirmed — nothing was done.')
    }
    return
  }
  if (!await confirm('Are you sure?', { terminal })) {
    throw new CancelledError('Not confirmed — nothing was done.')
  }
}
