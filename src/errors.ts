/**
 * An error the user caused or can fix (a bad argument, a refused confirmation). `runCommand` prints its message
 * without a stack trace and exits with its code. Anything else is a bug and is printed with its stack.
 */
export class CliError extends Error {
  constructor(message: string, readonly exitCode = 1) {
    super(message)
    this.name = 'CliError'
  }
}

/** The user cancelled (Ctrl-C in a prompt, or "no" to a confirmation). Exit code 130, like a shell interrupt. */
export class CancelledError extends CliError {
  constructor(message = 'Cancelled.') {
    super(message, 130)
    this.name = 'CancelledError'
  }
}
