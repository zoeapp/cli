import { PassThrough, Writable } from 'node:stream'

import type { Terminal } from '../src/terminal'


export const KEY = {
  up: '\u001B[A',
  down: '\u001B[B',
  enter: '\r',
  space: ' ',
  right: '\u001B[C',
  backspace: '\u007F',
  ctrlC: '\u0003',
} as const

/** A terminal for tests: `type()` feeds keys after the prompt is listening; `output()` is what it printed. */
export function fakeTerminal(options: { interactive?: boolean } = {}) {
  const input = new PassThrough()
  let printed = ''
  let data = ''
  const output = new Writable({
    write(chunk, _encoding, done) {
      printed += String(chunk)
      done()
    },
  })
  const dataStream = new Writable({
    write(chunk, _encoding, done) {
      data += String(chunk)
      done()
    },
  })
  const terminal: Terminal = { input, output, data: dataStream, interactive: options.interactive ?? true, color: false }
  return {
    terminal,
    /** each key on its own tick, the way a person types */
    type(...keys: string[]): void {
      keys.forEach((key, index) => setTimeout(() => input.write(key), 5 * (index + 1)))
    },
    output: () => printed,
    data: () => data,
  }
}
