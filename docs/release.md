# Release Process

## Overview

Releases follow a manual version bump + tag push workflow. A GitHub Actions workflow automatically creates the GitHub Release with auto-generated release notes when a tag is pushed.

## Steps

### 1. Determine version number

Follow [Semantic Versioning](https://semver.org/):

- **patch** (0.x.Y): bug fixes only
- **minor** (0.Y.0): new features, non-breaking changes
- **major** (Y.0.0): breaking changes

### 2. Bump version in all three files

All versions must stay in sync:

| File | Field |
|------|-------|
| `package.json` | `version` |
| `apps/claude-code/.claude-plugin/plugin.json` | `version` |
| `apps/opencode/package.json` | `version` |

### 3. Commit

```bash
git add package.json apps/claude-code/.claude-plugin/plugin.json apps/opencode/package.json
git commit -m "release: version X.Y.Z"
```

### 4. Tag and push

```bash
git tag X.Y.Z
git push origin main --tags
```

The tag format must be `X.Y.Z` (no `v` prefix). The release workflow validates this pattern.

### 5. GitHub Release (automatic)

The `.github/workflows/release.yml` workflow triggers on any tag push and:

1. Validates the tag matches `X.Y.Z` format
1. Creates a GitHub Release via `softprops/action-gh-release`
1. Auto-generates release notes from merged PRs since the last tag
1. Publishes `annotaitr` and `annotaitr-opencode` to npm with provenance through npm trusted publishing, so npmjs.com shows that the tarball was built by this workflow and no npm token is stored in the repository. This needs the `repository` field in both `package.json` files to keep pointing at this repository

### 6. Verify

```bash
gh release view X.Y.Z
```

Both packages on npmjs.com show a provenance badge once the publish job has run.

If the publish job fails part way, for example on a transient error of the sigstore transparency log, re-run the failed job. A version that is already on npm is skipped, so only the missing package is published.

### npm trusted publisher (one time per package)

On npmjs.com, open each package (`annotaitr`, `annotaitr-opencode`), go to Settings, Trusted publisher, GitHub Actions and enter user `konradmichalik`, repository `annotaitr` and workflow filename `release.yml`. Under allowed actions, enable `npm publish`, since the workflow publishes directly. The publish job needs npm 11.5.1 or newer and Node 22.14 or newer, which is why it runs on Node 24.

## Checklist

- [ ] All changes merged to `main`
- [ ] Tests pass (`npm test`)
- [ ] Version bumped in all three files
- [ ] Commit message: `release: version X.Y.Z`
- [ ] Tag format: `X.Y.Z` (no `v` prefix)
- [ ] Tag pushed, GitHub Release created automatically
