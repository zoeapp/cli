import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { stripAnsi, visibleWidth } from '../src/terminal'
import { createUi } from '../src/ui'
import { fakeTerminal } from './helpers'


describe('ui', () => {
  it('a bordered table: headers, numbers aligned right', () => {
    const fake = fakeTerminal()
    createUi(fake.terminal).table([{ service: 'api', running: 2 }, { service: 'scheduler', running: 10 }])

    assert.equal(fake.output(), [
      '╭───────────┬─────────╮',
      '│ service   │ running │',
      '├───────────┼─────────┤',
      '│ api       │       2 │',
      '│ scheduler │      10 │',
      '╰───────────┴─────────╯',
      '',
    ].join('\n'))
  })

  it('a box, a badge, key / value lines, intro and outro', () => {
    const fake = fakeTerminal()
    const ui = createUi(fake.terminal)
    ui.intro('tool', 'Operator tools')
    ui.box(['two', 'lines'], { title: 'Plan', tone: 'info' })
    ui.keyValue({ stage: 'prod', processes: 'api' })
    ui.success(`${ui.badge('PROD', 'danger')} restarted`)
    ui.outro('done')

    assert.equal(fake.output(), [
      '┌  [tool]  Operator tools',
      '│',
      '╭─ Plan ─╮',
      '│ two    │',
      '│ lines  │',
      '╰────────╯',
      '  stage      prod',
      '  processes  api',
      '✓ [PROD] restarted',
      '│',
      '└  done',
      '',
    ].join('\n'))
  })

  it('a task: ✓ with its time, or ✗ and the error goes on', async () => {
    const fake = fakeTerminal()
    const ui = createUi(fake.terminal)

    assert.equal(await ui.task('build', () => 42), 42)
    await assert.rejects(ui.task('deploy', () => Promise.reject(new Error('down'))), /down/u)
    assert.match(fake.output(), /… build\n✓ build \(\d+ ms\)\n… deploy\n✗ deploy \(\d+ ms\)\n/u)
  })

  it('with colours: a spinner redraws in place, and ANSI codes take no width', async () => {
    const fake = fakeTerminal()
    const ui = createUi({ ...fake.terminal, color: true })
    await ui.task('build', () => new Promise(resolve => setTimeout(resolve, 200)))

    // the first frame is drawn at once, the next ~80 ms later (exact times vary by machine)
    assert.match(stripAnsi(fake.output()), /\r⠋ build \(\d+ ms\)\r⠙ build \(\d+ ms\)/u)
    assert.match(stripAnsi(fake.output()), /✓ build \(\d+ ms\)\n$/u)
    assert.equal(visibleWidth(ui.badge('PROD', 'danger')), 6)
  })

  it('data goes to stdout, messages never do', () => {
    const fake = fakeTerminal()
    const ui = createUi(fake.terminal)
    ui.info('hello')
    ui.data({ id: 1 })

    assert.equal(fake.data(), '{\n  "id": 1\n}\n')
    assert.doesNotMatch(fake.data(), /hello/u)
  })
})

describe('ui.table maxWidth', () => {
  it('cuts long cells with …, and flattens line breaks', () => {
    const fake = fakeTerminal()
    createUi(fake.terminal).table([{ error: 'connection refused\nat socket' }], undefined, { maxWidth: 10 })

    assert.match(fake.output(), /│ connectio… │/u)
  })
})

describe('ui.watch', () => {
  it('runs again every interval until stopped; a failed run shows its error and the watch goes on', async () => {
    const fake = fakeTerminal()
    const ui = createUi(fake.terminal)
    const stop = new AbortController()
    let runs = 0
    await ui.watch(20, () => {
      runs += 1
      if (runs === 2) {
        throw new Error('throttled')
      }
      if (runs === 3) {
        stop.abort()
      }
    }, { title: 'status', signal: stop.signal })

    assert.equal(runs, 3)
    assert.match(fake.output(), /↻ status {2}every 20ms · .+ · Ctrl-C stops\n/u)
    assert.match(fake.output(), /✗ throttled/u)
  })
})
