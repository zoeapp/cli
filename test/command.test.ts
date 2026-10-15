import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { defineCommand, runCommand, runProgram } from '../src/command'
import { environmentGuard, environmentOption } from '../src/environment'
import { CliError } from '../src/errors'
import { fakeTerminal, KEY } from './helpers'


const restarted: string[][] = []

const restart = defineCommand({
  name: 'restart',
  description: 'Restart processes',
  group: 'Deploy',
  options: {
    stage: environmentOption({ environments: ['dev', 'prod'] as const, aliases: { development: 'dev', production: 'prod' }, protected: ['prod'] }),
    process: { type: 'list', description: 'Processes', choices: ['api', 'worker', 'scheduler'] as const, all: true, required: true, ask: true },
  },
  examples: ['tool restart --stage dev --process api,worker'],
  guard: ({ stage, process }) => environmentGuard(stage, ['prod'], `restart ${process.join(', ')}`),
  run({ args, ui }) {
    // the types flow: stage is 'dev' | 'prod', process is Array<'api' | 'worker' | 'scheduler'>
    restarted.push([args.stage, ...args.process])
    ui.success(`restarted ${args.process.join(', ')} in ${args.stage}`)
  },
})

describe('runCommand', () => {
  it('everything on the command line: runs, exit code 0', async () => {
    const fake = fakeTerminal({ interactive: false })

    assert.equal(await runCommand(restart, ['STAGE=dev', 'PROCESS=api,worker'], { terminal: fake.terminal, env: {} }), 0)
    assert.deepEqual(restarted.at(-1), ['dev', 'api', 'worker'])
    assert.match(fake.output(), /✓ restarted api, worker in dev/u)
  })

  it('what is missing is asked: the environment (one), then the processes (several)', async () => {
    const fake = fakeTerminal()
    fake.type(KEY.enter, 'a', KEY.enter)

    assert.equal(await runCommand(restart, [], { terminal: fake.terminal, env: {} }), 0)
    assert.deepEqual(restarted.at(-1), ['dev', 'api', 'worker', 'scheduler'])
  })

  it('a protected environment is confirmed first; "no" runs nothing (exit 130)', async () => {
    const before = restarted.length
    const no = fakeTerminal()
    no.type('no\n')
    assert.equal(await runCommand(restart, ['--stage=production', '--process=api'], { terminal: no.terminal, env: {} }), 130)
    assert.equal(restarted.length, before)
    assert.match(no.output(), /╭─ \[DANGER\] ─+╮\n│ About to restart api in PROD\. │/u)
    assert.match(no.output(), /▲ Not confirmed — nothing was done\./u)

    const yes = fakeTerminal()
    yes.type('y\n')
    assert.equal(await runCommand(restart, ['--stage=prod', '--process=api'], { terminal: yes.terminal, env: {} }), 0)
    assert.deepEqual(restarted.at(-1), ['prod', 'api'])
  })

  it('without a terminal a protected run needs --yes', async () => {
    const fake = fakeTerminal({ interactive: false })
    assert.equal(await runCommand(restart, ['--stage=prod', '--process=all'], { terminal: fake.terminal, env: {} }), 1)
    assert.match(fake.output(), /this needs a confirmation: run it in a terminal, or pass --yes/u)

    const yes = fakeTerminal({ interactive: false })
    assert.equal(await runCommand(restart, ['--stage=prod', '--process=all', '-y'], { terminal: yes.terminal, env: {} }), 0)
    assert.match(yes.output(), /confirmed with --yes/u)
  })

  it('a wrong value is an error naming the choices (exit 1), and nothing runs', async () => {
    const before = restarted.length
    const fake = fakeTerminal({ interactive: false })

    assert.equal(await runCommand(restart, ['--stage=staging', '--process=api'], { terminal: fake.terminal, env: {} }), 1)
    assert.match(fake.output(), /✗ --stage \/ STAGE=: "staging" is not one of dev, prod/u)
    assert.equal(restarted.length, before)
  })

  it('--help: usage, every option with its choices, examples', async () => {
    const fake = fakeTerminal({ interactive: false })

    assert.equal(await runCommand(restart, ['--help'], { terminal: fake.terminal, env: {}, invocation: 'tool restart' }), 0)
    const help = fake.output()
    assert.match(help, /\[tool restart\] {2}Restart processes\n\nUSAGE\n {2}tool restart \[options\]\n/u)
    assert.match(help, /--process \/ PROCESS= {3}Processes\n {25}a comma list of api, worker, scheduler or all · required · asked when missing/u)
    assert.match(help, /EXAMPLES\n {2}\$ tool restart --stage dev --process api,worker/u)
  })

  it('a thrown CliError keeps its exit code; a bug prints its stack and exits 1', async () => {
    const failing = (error: Error) => defineCommand({ name: 'fail', description: '', run() {
      throw error
    } })
    const fake = fakeTerminal({ interactive: false })

    assert.equal(await runCommand(failing(new CliError('nope', 3)), [], { terminal: fake.terminal, env: {} }), 3)
    assert.equal(await runCommand(failing(new Error('boom')), [], { terminal: fake.terminal, env: {} }), 1)
    assert.match(fake.output(), /✗ Error: boom\n {4}at /u)
  })
})

describe('runProgram', () => {
  const status = defineCommand({ name: 'status', description: 'Show status', group: 'Deploy', run: ({ ui }) => ui.data('ok') })
  const program = { name: 'tool', description: 'Operator tools', commands: [restart, status] }

  it('names the command; options follow it', async () => {
    const fake = fakeTerminal({ interactive: false })

    assert.equal(await runProgram(program, ['status'], { terminal: fake.terminal, env: {} }), 0)
    assert.equal(fake.data(), 'ok\n')
  })

  it('no command: a menu to pick from with a terminal, the help without one', async () => {
    const fake = fakeTerminal()
    fake.type(KEY.down, KEY.enter)
    assert.equal(await runProgram(program, [], { terminal: fake.terminal, env: {} }), 0)
    assert.equal(fake.data(), 'ok\n')
    assert.match(fake.output(), /┌ {2}\[tool\] {2}Operator tools/u)

    const help = fakeTerminal({ interactive: false })
    assert.equal(await runProgram(program, [], { terminal: help.terminal, env: {} }), 0)
    assert.match(help.output(), /DEPLOY\n {2}restart {3}Restart processes\n {2}status {4}Show status/u)
  })

  it('an unknown command is an error', async () => {
    const fake = fakeTerminal({ interactive: false })

    assert.equal(await runProgram(program, ['restar'], { terminal: fake.terminal, env: {} }), 1)
    assert.match(fake.output(), /Unknown command "restar"/u)
  })
})
