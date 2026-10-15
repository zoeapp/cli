import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { CancelledError, CliError } from '../src/errors'
import { confirm, confirmDanger, multiselect, select, text } from '../src/prompts'
import { fakeTerminal, KEY } from './helpers'


describe('prompts', () => {
  it('select: arrows move (and wrap), enter chooses; the answer is echoed', async () => {
    const fake = fakeTerminal()
    fake.type(KEY.up, KEY.enter)

    assert.equal(await select('Environment', ['dev', 'prod'], { terminal: fake.terminal }), 'prod')
    assert.match(fake.output(), /\? Environment {2}\(↑\/↓ move · enter choose\)/u)
    assert.match(fake.output(), /✔ Environment · prod/u)
  })

  it('select: starts on `initial`, shows labels and hints', async () => {
    const fake = fakeTerminal()
    fake.type(KEY.enter)

    assert.equal(await select('Pick', [{ value: 'a', label: 'Alpha', hint: 'first' }, { value: 'b', label: 'Beta' }], { terminal: fake.terminal, initial: 'b' }), 'b')
    assert.match(fake.output(), /Alpha first/u)
  })

  it('multiselect: space ticks, `a` ticks all, enter needs at least one', async () => {
    const fake = fakeTerminal()
    fake.type(KEY.enter, KEY.space, KEY.down, KEY.down, KEY.space, KEY.enter)
    assert.deepEqual(await multiselect('Processes', ['api', 'worker', 'scheduler'], { terminal: fake.terminal }), ['api', 'scheduler'])

    const all = fakeTerminal()
    all.type('a', KEY.enter)
    assert.deepEqual(await multiselect('Processes', ['api', 'worker'], { terminal: all.terminal }), ['api', 'worker'])
  })

  it('Ctrl-C cancels a picker', async () => {
    const fake = fakeTerminal()
    fake.type(KEY.ctrlC)

    await assert.rejects(select('Environment', ['dev', 'prod'], { terminal: fake.terminal }), CancelledError)
  })

  it('confirm: yes / no, and enter takes the default', async () => {
    const yes = fakeTerminal()
    yes.type('yes\n')
    assert.equal(await confirm('Go on?', { terminal: yes.terminal }), true)

    const enter = fakeTerminal()
    enter.type('\n')
    assert.equal(await confirm('Go on?', { terminal: enter.terminal, default: true }), true)

    const no = fakeTerminal()
    no.type('nope\n')
    assert.equal(await confirm('Go on?', { terminal: no.terminal }), false)
  })

  it('text: the default, and validation asks again', async () => {
    const fake = fakeTerminal()
    fake.type('\n')
    assert.equal(await text('Name', { terminal: fake.terminal, default: 'ada' }), 'ada')

    const retry = fakeTerminal()
    retry.type('x\n', 'abc\n')
    assert.equal(await text('Code', { terminal: retry.terminal, validate: value => (value.length < 3 ? 'At least 3 letters' : undefined) }), 'abc')
    assert.match(retry.output(), /✗ At least 3 letters/u)
  })

  it('confirmDanger: a refusal or a wrong word cancels', async () => {
    const no = fakeTerminal()
    no.type('n\n')
    await assert.rejects(confirmDanger('About to restart production.', { terminal: no.terminal }), CancelledError)

    const typed = fakeTerminal()
    typed.type('prod\n')
    await assert.rejects(confirmDanger('About to drop it.', { terminal: typed.terminal, typeToConfirm: 'production' }), /Not confirmed/u)

    const right = fakeTerminal()
    right.type('production\n')
    await confirmDanger('About to drop it.', { terminal: right.terminal, typeToConfirm: 'production' })
  })

  it('without a terminal every prompt is an error that says how to pass the answer', async () => {
    const { terminal } = fakeTerminal({ interactive: false })

    await assert.rejects(select('Environment', ['dev'], { terminal }), (err: Error) => err instanceof CliError && /no terminal to ask in/u.test(err.message))
    await assert.rejects(confirm('Sure?', { terminal }), CliError)
  })
})
