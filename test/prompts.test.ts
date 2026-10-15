import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { CancelledError, CliError } from '../src/errors'
import { confirm, confirmDanger, multiselect, password, select, text } from '../src/prompts'
import { fakeTerminal, KEY } from './helpers'


describe('prompts', () => {
  it('select: a card with the choices and the keys; arrows move (and wrap), enter chooses; the answer collapses it', async () => {
    const fake = fakeTerminal()
    fake.type(KEY.up, KEY.enter)

    assert.equal(await select('Environment', ['dev', 'prod'], { terminal: fake.terminal }), 'prod')
    assert.match(fake.output(), /^◆ {2}Environment\n│ {2}› ● dev\n│ {4}○ prod\n└ {2}\[↑↓\] move {2}\[enter\] choose {2}\[type\] filter\n/u)
    assert.match(fake.output(), /◇ {2}Environment\n│ {2}prod\n$/u)
  })

  it('select: starts on `initial`, shows labels and hints, answers the value', async () => {
    const fake = fakeTerminal()
    fake.type(KEY.enter)

    assert.equal(await select('Pick', [{ value: 'a', label: 'Alpha', hint: 'first' }, { value: 'b', label: 'Beta' }], { terminal: fake.terminal, initial: 'b' }), 'b')
    assert.match(fake.output(), /○ Alpha {2}first/u)
    assert.match(fake.output(), /│ {2}Beta\n$/u)
  })

  it('select: typing filters, backspace edits the filter', async () => {
    const fake = fakeTerminal()
    fake.type('s', 'c', 'x', KEY.backspace, KEY.enter)

    assert.equal(await select('Process', ['api', 'worker', 'scheduler'], { terminal: fake.terminal }), 'scheduler')
  })

  it('select: a filter that matches nothing is an error, not an answer', async () => {
    const fake = fakeTerminal()
    fake.type('z', KEY.enter, KEY.backspace, KEY.enter)

    assert.equal(await select('Process', ['api', 'worker'], { terminal: fake.terminal }), 'api')
  })

  it('select: a long list scrolls', async () => {
    const fake = fakeTerminal()
    fake.type(KEY.enter)
    const many = Array.from({ length: 12 }, (_none, index) => `item-${index}`)

    assert.equal(await select('Pick', many, { terminal: fake.terminal, initial: 'item-6', maxItems: 4 }), 'item-6')
    assert.match(fake.output(), /│ {4}↑ 4 more\n│ {4}○ item-4\n│ {4}○ item-5\n│ {2}› ● item-6\n│ {4}○ item-7\n│ {4}↓ 4 more/u)
  })

  it('multiselect: space ticks, `a` ticks all, enter needs at least one (an error card until then)', async () => {
    const fake = fakeTerminal()
    fake.type(KEY.enter, KEY.space, KEY.down, KEY.down, KEY.space, KEY.enter)
    assert.deepEqual(await multiselect('Processes', ['api', 'worker', 'scheduler'], { terminal: fake.terminal }), ['api', 'scheduler'])
    assert.match(fake.output(), /◆ {2}Processes {2}0 of 3 selected\n│ {2}› ◻ api/u)
    assert.match(fake.output(), /◇ {2}Processes\n│ {2}api, scheduler\n$/u)

    const all = fakeTerminal()
    all.type('a', KEY.enter)
    assert.deepEqual(await multiselect('Processes', ['api', 'worker'], { terminal: all.terminal }), ['api', 'worker'])
  })

  it('Ctrl-C cancels a picker and marks it cancelled', async () => {
    const fake = fakeTerminal()
    fake.type(KEY.ctrlC)

    await assert.rejects(select('Environment', ['dev', 'prod'], { terminal: fake.terminal }), CancelledError)
    assert.match(fake.output(), /■ {2}Environment\n│ {2}cancelled\n$/u)
  })

  it('confirm: a Yes / No toggle; y / n choose, arrows switch, enter takes what is highlighted', async () => {
    const yes = fakeTerminal()
    yes.type('yes\n')
    assert.equal(await confirm('Go on?', { terminal: yes.terminal }), true)
    assert.match(yes.output(), /│ {2}○ Yes \/ ● No\n/u)

    const enter = fakeTerminal()
    enter.type('\n')
    assert.equal(await confirm('Go on?', { terminal: enter.terminal, default: true }), true)

    const arrows = fakeTerminal()
    arrows.type(KEY.right, KEY.enter)
    assert.equal(await confirm('Go on?', { terminal: arrows.terminal }), true)

    const no = fakeTerminal()
    no.type('nope\n')
    assert.equal(await confirm('Go on?', { terminal: no.terminal }), false)
  })

  it('text: enter alone takes the default; validation keeps the card open with the problem', async () => {
    const fake = fakeTerminal()
    fake.type('\n')
    assert.equal(await text('Name', { terminal: fake.terminal, default: 'ada' }), 'ada')

    const retry = fakeTerminal()
    retry.type('x', KEY.enter, KEY.backspace, 'abc', KEY.enter)
    assert.equal(await text('Code', { terminal: retry.terminal, validate: value => (value.length < 3 ? 'At least 3 letters' : undefined) }), 'abc')
    assert.match(retry.output(), /◇ {2}Code\n│ {2}abc\n$/u)
  })

  it('password: never echoes the secret', async () => {
    const fake = fakeTerminal()
    fake.type('s3cret', KEY.enter)

    assert.equal(await password('Token', { terminal: fake.terminal }), 's3cret')
    assert.doesNotMatch(fake.output(), /s3cret/u)
    assert.match(fake.output(), /│ {2}••••••\n$/u)
  })

  it('confirmDanger: the message in a danger box; a refusal or a wrong word cancels', async () => {
    const no = fakeTerminal()
    no.type('n\n')
    await assert.rejects(confirmDanger('About to restart production.', { terminal: no.terminal }), CancelledError)
    assert.match(no.output(), /^╭─ \[DANGER\] ─+╮\n│ About to restart production\. +│\n╰─+╯\n/u)

    const typed = fakeTerminal()
    typed.type('prod\n')
    await assert.rejects(confirmDanger('About to drop it.', { terminal: typed.terminal, typeToConfirm: 'production' }), /Not confirmed/u)

    const empty = fakeTerminal()
    empty.type('\n')
    await assert.rejects(confirmDanger('About to drop it.', { terminal: empty.terminal, typeToConfirm: 'production' }), /Not confirmed/u)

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
