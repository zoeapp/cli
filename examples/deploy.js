// A runnable example: `npm run example`, then try `node examples/deploy.js restart`, `... --help`, or no command at all.
// It only prints what it would do.
const { defineCommand, environmentGuard, environmentOption, main } = require('../dist')

const environment = environmentOption({ environments: ['dev', 'prod'], aliases: { development: 'dev', production: 'prod' } })

const restart = defineCommand({
  name: 'restart',
  description: 'Restart one or more services',
  group: 'Deploy',
  options: {
    stage: environment,
    services: { type: 'list', description: 'Services to restart', choices: ['api', 'worker', 'scheduler'], all: true, required: true, ask: true },
  },
  examples: ['node examples/deploy.js restart STAGE=dev SERVICES=api,worker', 'node examples/deploy.js restart --stage prod --services all --yes'],
  guard: ({ stage, services }) => environmentGuard(stage, ['prod'], `restart ${services.join(', ')}`),
  async run({ args, ui }) {
    ui.keyValue({ environment: args.stage, services: args.services.join(', ') })
    for (const service of args.services) {
      await ui.task(`restart ${service} in ${args.stage}`, () => new Promise(resolve => setTimeout(resolve, 300)))
    }
    ui.outro('done — nothing was really restarted, this is an example')
  },
})

const status = defineCommand({
  name: 'status',
  description: 'Show the state of the services',
  group: 'Deploy',
  options: { stage: environment },
  run({ args, ui }) {
    ui.table([
      { service: 'api', running: 2, desired: 2, rollout: 'COMPLETED' },
      { service: 'worker', running: 1, desired: 1, rollout: 'IN_PROGRESS' },
    ])
    ui.detail(`environment: ${args.stage}`)
  },
})

main({ name: 'node examples/deploy.js', description: 'Example operator tool', commands: [restart, status] })
