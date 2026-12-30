# Contributing

This package is maintained by Cosmic Latte and is used in production by the company's own services. The source is
public and MIT licensed, but development is done by the maintainers.

## Issues are welcome

Open an issue with one of the forms: **Bug report**, **Feature request** or **Question**. Each form applies its
label; blank issues are turned off. A maintainer triages every issue and decides what is built.

## Pull requests are closed to the public

Only the maintainers listed in `.github/CODEOWNERS` can open pull requests; GitHub refuses them from anyone else.
If you have a fix in mind, describe it in an issue, with a code sketch if that helps, and a maintainer will take it
from there. You are free to fork and change the code for your own use under the licence.

## For maintainers

- **Node 22 is the baseline.** `engines` says `>=22`, and the code and the type definitions must keep working
  there. Do not use APIs that only exist in later Node versions.
- **No runtime dependencies.** CI fails if anything appears under `dependencies`.
- **The published output is the contract.** A change to the build toolchain (TypeScript, `@types/node`) is only
  accepted once the built `dist/` has been checked against the services that consume it: same JavaScript, and
  type definitions that older supported TypeScript versions still accept.
- Branch from `master`; `npm run typecheck && npm test && npm run build` must pass; add a `CHANGELOG.md` entry for
  anything a user of the package would notice. Commit and PR titles follow Conventional Commits.
- `master` is protected: no direct pushes, no force pushes, linear history. Every pull request needs green CI
  (tests on Node 22 and 24, package contents, security audit) and an approval from a code owner.
- Only maintainers merge, and only maintainers create `v*` release tags, which is what publishes a release.

## Licence

The package is released under the [MIT licence](LICENSE).

## Security

Do not open a public issue for a vulnerability. See [SECURITY.md](SECURITY.md).
