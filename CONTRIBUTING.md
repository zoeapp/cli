# Contributing

Thanks for taking the time. This package is maintained by the Zoe team and is used in production by the
company's own services, so changes are held to what those services can run.

## Ground rules

- **Node 22 is the baseline.** `engines` says `>=22`, and the code and the type definitions must keep working
  there. Do not use APIs that only exist in later Node versions.
- **No runtime dependencies.** CI fails if anything appears under `dependencies`.
- **The published output is the contract.** A change to the build toolchain (TypeScript, `@types/node`) is only
  accepted once the built `dist/` has been checked against the services that consume it: same JavaScript, and
  type definitions that older supported TypeScript versions still accept.
- **Breaking changes need an issue first.** Open one and wait for a maintainer before writing the code.

## Workflow

1. Fork the repository and create a branch from `master`.
2. `npm ci`, then make the change with tests.
3. `npm run typecheck && npm test && npm run build` must pass.
4. Add a `CHANGELOG.md` entry for anything a user of the package would notice.
5. Open a pull request. Commit and PR titles follow Conventional Commits (`feat:`, `fix:`, `docs:`, `chore:`).

## How changes land

- `master` is protected: no direct pushes, no force pushes, linear history.
- Every pull request needs green CI (tests on Node 22 and 24, package contents, security audit) and an approval
  from a code owner listed in `.github/CODEOWNERS`.
- Only maintainers merge, and only maintainers create `v*` release tags, which is what publishes a release.
- Workflows on pull requests from first-time contributors run after a maintainer approves them.

## Licence

The package is currently published without an open-source licence (`UNLICENSED`). If that matters for your
contribution or your use of the code, open an issue before investing time.

## Security

Do not open a public issue for a vulnerability. See [SECURITY.md](SECURITY.md).
