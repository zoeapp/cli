import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { convert, parseArgv, resolveValues } from '../src/args'
import { CliError } from '../src/errors'
import { fakeTerminal, KEY } from './helpers'

import type { OptionSpecs } from '../src/args'


describe('parseArgv', () => {
  it('reads --name value, --name=value, flags, --no-flag, short flags and make-style NAME=value', () => {
    const parsed = parseArgv(['deploy', '--stage', 'prod', '--batch-size=50', '--dry', '--no-color', '-y', 'PROCESS=api,worker', '--', '--raw'], { y: 'yes' })

    assert.deepEqual(Object.fromEntries(parsed.named), { stage: 'prod', batchsize: '50', dry: true, color: 'false', yes: true, process: 'api,worker' })
    assert.deepEqual(parsed.positional, ['deploy', '--raw'])
  })

  it('a flag followed by an assignment does not swallow it', () => {
    assert.deepEqual(Object.fromEntries(parseArgv(['--dry', 'STAGE=dev']).named), { dry: true, stage: 'dev' })
  })
})

describe('convert', () => {
  const processes = { type: 'list', description: 'Processes', choices: ['api', 'worker', 'scheduler'], all: true, aliases: { web: 'api' } } as const

  it('a list: comma separated, deduplicated, `all` expanded, aliases resolved', () => {
    assert.deepEqual(convert('process', processes, 'worker, api,worker'), ['worker', 'api'])
    assert.deepEqual(convert('process', processes, 'all'), ['api', 'worker', 'scheduler'])
    assert.deepEqual(convert('process', processes, 'web'), ['api'])
  })

  it('a value outside the choices names the choices', () => {
    assert.throws(() => convert('process', processes, 'api,workr'), /--process \/ PROCESS=: "workr" is not one of api, worker, scheduler, all/u)
  })

  it('numbers and booleans', () => {
    assert.equal(convert('batch', { type: 'number', description: '', integer: true, min: 1 }, '50'), 50)
    assert.throws(() => convert('batch', { type: 'number', description: '', integer: true }, '1.5'), /a whole number/u)
    assert.throws(() => convert('batch', { type: 'number', description: '', min: 1 }, '0'), /outside 1/u)
    assert.equal(convert('dry', { type: 'boolean', description: '' }, 'yes'), true)
    assert.equal(convert('dry', { type: 'boolean', description: '' }, true), true)
    assert.throws(() => convert('dry', { type: 'boolean', description: '' }, 'maybe'), /not yes \/ no/u)
  })
})

describe('resolveValues', () => {
  const specs = {
    stage: { type: 'string', description: 'Environment', choices: ['dev', 'prod'], aliases: { development: 'dev' }, required: true, ask: true },
    batch: { type: 'number', description: 'Batch', default: 100, env: 'BATCH' },
    dry: { type: 'boolean', description: 'Dry run' },
  } as const satisfies OptionSpecs

  it('the command line wins, then the environment variable, then the default; a boolean defaults to false', async () => {
    const { terminal } = fakeTerminal({ interactive: false })

    assert.deepEqual(await resolveValues(specs, parseArgv(['STAGE=development']), { terminal, env: { BATCH: '7' } }), { stage: 'dev', batch: 7, dry: false })
    assert.deepEqual(await resolveValues(specs, parseArgv(['--stage', 'prod', '--batch', '3']), { terminal, env: { BATCH: '7' } }), { stage: 'prod', batch: 3, dry: false })
    assert.deepEqual(await resolveValues(specs, parseArgv(['--stage=dev']), { terminal, env: {} }), { stage: 'dev', batch: 100, dry: false })
  })

  it('an empty value (what make passes for an unset variable) counts as missing; without a terminal that is an error', async () => {
    const { terminal } = fakeTerminal({ interactive: false })

    await assert.rejects(resolveValues(specs, parseArgv(['STAGE=']), { terminal, env: {} }), (err: Error) => {
      assert.ok(err instanceof CliError)
      assert.equal(err.message, 'Missing --stage / STAGE= — one of dev, prod (there is no terminal to ask in)')
      return true
    })
  })

  it('missing and a person is there: asked with a picker', async () => {
    const fake = fakeTerminal()
    fake.type(KEY.down, KEY.enter)

    assert.deepEqual(await resolveValues(specs, parseArgv([]), { terminal: fake.terminal, env: {} }), { stage: 'prod', batch: 100, dry: false })
    assert.match(fake.output(), /◇ {2}Environment\n│ {2}prod/u)
  })

  it('an unknown argument is refused, built-in flags are not', async () => {
    const { terminal } = fakeTerminal({ interactive: false })

    await assert.rejects(resolveValues(specs, parseArgv(['--stage=dev', '--stagee=x']), { terminal, env: {} }), /Unknown argument: stagee/u)
    await resolveValues(specs, parseArgv(['--stage=dev', '--yes', '-h']), { terminal, env: {} })
  })
})

describe('repeated options', () => {
  it('given twice, the values join into a comma list', async () => {
    const { terminal } = fakeTerminal({ interactive: false })
    const specs = { id: { type: 'list', description: 'Ids' } } as const satisfies OptionSpecs

    assert.deepEqual(await resolveValues(specs, parseArgv(['--id', '1', '--id=2', 'ID=3']), { terminal, env: {} }), { id: ['1', '2', '3'] })
  })
})

describe('durations', () => {
  const reload = { type: 'duration', description: 'Reload every', default: '1s', min: '500ms' } as const

  it('500ms, 10s, 1m, 1h and bare seconds, in milliseconds; the default is a duration too', async () => {
    assert.equal(convert('reload', reload, '500ms'), 500)
    assert.equal(convert('reload', reload, '10s'), 10_000)
    assert.equal(convert('reload', reload, '1.5m'), 90_000)
    assert.equal(convert('reload', reload, '1h'), 3_600_000)
    assert.equal(convert('reload', reload, '5'), 5000)
    const { terminal } = fakeTerminal({ interactive: false })
    assert.deepEqual(await resolveValues({ reload }, parseArgv([]), { terminal, env: {} }), { reload: 1000 })
  })

  it('not a duration, or shorter than min, is an error', () => {
    assert.throws(() => convert('reload', reload, 'soon'), /"soon" is not a duration — e\.g\. 500ms, 10s, 1m, 1h/u)
    assert.throws(() => convert('reload', reload, '100ms'), /100ms is shorter than 500ms/u)
  })
})
