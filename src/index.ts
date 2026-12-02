/**
 * @cosmiclatte/cli — a small, dependency-free toolkit for friendly command-line tools.
 *
 *   defineCommand / runCommand / runProgram / main   commands with typed options, --help, guards and exit codes
 *   select / multiselect / confirm / text / password / confirmDanger   interactive prompts drawn as cards (arrow keys, space, enter)
 *   environmentOption / environmentGuard   "which environment" + the confirmation before a protected one
 *   createUi   intro / outro, ✓ ✗ ▲ messages, boxes, badges, bordered tables, spinner tasks, data on stdout
 */
export { BUILT_IN, convert, describeChoices, formatDuration, normaliseName, parseArgv, parseDuration, resolveValues, spelling } from './args'
export type { BooleanOption, DurationOption, ListOption, NumberOption, OptionSpec, OptionSpecs, ParsedArgv, StringOption, Values } from './args'
export { defineCommand, formatCommandHelp, formatProgramHelp, main, runCommand, runProgram } from './command'
export type { CommandContext, CommandSpec, Guard, MainOptions, ProgramSpec, RunOptions } from './command'
export { environmentGuard, environmentOption } from './environment'
export type { EnvironmentConfig } from './environment'
export { CancelledError, CliError } from './errors'
export { confirm, confirmDanger, drawBox, multiselect, password, select, SYMBOL, text } from './prompts'
export type { Choice, PromptOptions } from './prompts'
export { badge, columnsOf, keyCap, paint, processTerminal, stripAnsi, TONE, truncate, visibleWidth } from './terminal'
export type { Style, Terminal, Tone } from './terminal'
export { createUi } from './ui'
export type { Ui } from './ui'
