import type { StringOption } from './args'
import type { Guard } from './command'


export interface EnvironmentConfig<E extends string> {
  /** the environments, in the order a picker shows them: `['dev', 'prod']` */
  environments: readonly E[]
  /** other spellings: `{ development: 'dev', production: 'prod' }` */
  aliases?: Readonly<Record<string, E>>
  /** the ones a command must confirm before acting on (default: none) */
  protected?: readonly E[]
  description?: string
}

/**
 * The "which environment" option every operator command needs: one of the environments, its aliases accepted,
 * required, and asked when missing — never defaulted, so nothing ever runs against the wrong one by accident.
 */
export function environmentOption<E extends string>(config: EnvironmentConfig<E>): StringOption & { choices: readonly E[], required: true } {
  return {
    type: 'string',
    description: config.description ?? 'Environment',
    choices: config.environments,
    aliases: config.aliases,
    required: true,
    ask: true,
  }
}

/**
 * The guard for a protected environment: `environmentGuard(args.stage, ['prod'], 'restart the production API')`
 * answers a Guard (asked before the command runs) when the environment is protected, undefined otherwise.
 * `typeToConfirm` makes the person type the environment's name instead of answering y/n.
 */
export function environmentGuard<E extends string>(environment: E | undefined, protectedEnvironments: readonly E[], action: string, options: { typeToConfirm?: boolean } = {}): Guard | undefined {
  if (environment === undefined || !protectedEnvironments.includes(environment)) {
    return undefined
  }
  return { message: `About to ${action} in ${environment.toUpperCase()}.`, typeToConfirm: options.typeToConfirm ? environment : undefined }
}
