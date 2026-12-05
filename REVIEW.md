# Code and architecture review (`git-pull/gp-sphinx`)

Posture: `experimental` (`0.1.0a*` pre-1.0 uv and pnpm workspace of Sphinx
coordinator, theme, design-token, autodoc, UX, SEO, and build-backend packages).

[Posture](https://github.com/git-pull/.github/blob/HEAD/CONTRIBUTING.md#posture)
defines `experimental`, `stable` and `private`.

Review the complete change against `<base>`, including untracked files. Report
all findings in one pass without editing files. Follow
[.github/WRITING.md](.github/WRITING.md) and
[git-pull/.github/WRITING.md](https://github.com/git-pull/.github/blob/HEAD/WRITING.md).

## Workspace ownership

| Layer / workspace packages | Owns | Must not own |
| --- | --- | --- |
| Coordinator (`packages/gp-sphinx/`, `gp_sphinx`) | `merge_sphinx_config()`, `DEFAULT_EXTENSIONS`, `docs_url`-gated extension wiring | Docutils node transforms, directive parsing, or theme CSS rules owned by child packages |
| Theme and design tokens (`packages/gp-furo-tokens/`, `packages/gp-furo-theme/`, `packages/sphinx-gp-theme/`, `packages/sphinx-fonts/`) | `@gp-sphinx/furo-tokens` schemas, Vite-built CSS/JS (`gp-furo-theme/web/`), Furo template overrides, font preload wiring | Python autodoc introspection or cross-extension directive state |
| Autodoc and UX extensions (`packages/sphinx-autodoc-{api-style,argparse,docutils,fastmcp,pytest-fixtures,sphinx,typehints-gp}/`, `packages/sphinx-ux-{autodoc-layout,badges}/`) | Domain-specific Sphinx directives, docutils transforms, typed domain lookups (`env.domains.<name>_domain`), signature/field layout | Cross-importing another extension's `_`-prefixed internals or mutating global state outside `setup(app)` |
| SEO, diagrams, highlighting, and build backend (`packages/sphinx-gp-{opengraph,sitemap,llms,mermaid,highlighting}/`, `packages/sphinx-vite-builder/`) | Page metadata/sitemap/`llms.txt` output, Mermaid/Pygments rendering, PEP 517 Vite asset builds (`SPHINX_VITE_BUILDER_SKIP` escape hatch) | Coupling build-backend wheel assembly to live Sphinx app state |
| Release and governance scripts (`scripts/ci/`, the shared `check-workarounds` action) | Lockstep workspace version bumps (`bump_version.py`, `package_tools.py`), artifact smoke checks, `.github/workarounds.toml` verification | Divergent per-package version numbers |

### Adapter versus duplicated rule

`gp_sphinx.config.merge_sphinx_config()` coordinates shared defaults across
independent Sphinx extensions while each `packages/sphinx-*` distribution
adapts Sphinx and docutils hooks (`setup(app)`) for one domain. Block when an
extension duplicates another package's node builders or token definitions, uses
untyped `env.get_domain("...")` + casts where `env.domains.<name>_domain`
exists, or parses `.ambr` snapshot container syntax inside production code.

### Changing the map

Do not `BLOCK` against `<base>:REVIEW.md`'s prior owner row when a pull request
migrates an invariant cleanly to a single owner, updates callers, tests, and
`REVIEW.md` in the same diff, and states the old and new owner in the pull
request description. Before blocking on placement, state the strongest case
that the change is a valid boundary adapter or ownership transfer and explain
why that case fails.

### Rejected here

- **Lockstep version drift across workspace packages**: All publishable
  packages share one version updated via `just bump-version <version>` and
  checked by `scripts/ci/package_tools.py check-versions`. Never hand-edit a
  single package's version in isolation.
- **Full Sphinx builds in unit tests, function-scoped Sphinx fixtures, or blind
  snapshot updates** (`tests/_sphinx_scenarios.py`, `tests/_snapshots.py`):
  Test transforms and visitors against `docutils.nodes` directly, share full
  Sphinx builds at module or session scope via `build_shared_sphinx_result()`,
  avoid `unittest.mock.patch` on owning modules, and pair any
  `--snapshot-update` `.ambr` refresh with semantic assertions.
- **Broad exception catches outside foreign-object introspection boundaries**:
  Only the documented foreign-code boundaries allowlisted for `BLE001` in
  `pyproject.toml` may catch broad exceptions so a malformed user object cannot
  abort a build; elsewhere catch concrete exceptions and emit warnings via
  `sphinx.util.logging.getLogger(__name__)`.
- **Bare type/lint suppressions, dishonest `TypeGuard` narrowings, or
  import-time handler setup**: Keep `mypy --strict` and `ruff` clean without
  bare `# type: ignore` or `# noqa`, validate runtime structure inside every
  `TypeGuard` / `TypeIs` helper, and keep library `__init__.py` modules pure
  (`NullHandler` only).

## Regression baseline and decision

1. For bug fixes and behavioral changes, prove the regression test fails on
   `<base>` (or on `<pre_fix_head>` when fixing a defect introduced earlier in
   the same open pull request) at the lightest sufficient test level (`nodes.*`
   unit test, `SphinxScenario` integration test, or Vitest for `gp-furo-tokens`
   / `gp-furo-theme/web`).
2. Run the production-only revert check (for behavioral changes),
   `uv run ruff check .`, `uv run ruff format . --check`, `uv run mypy .`,
   `uv run python scripts/ci/package_tools.py check-versions`, `uv run pytest`
   (plus `pnpm --filter @gp-sphinx/furo-tokens test` and `type-check` when
   touching TS/CSS), and the shared `check-workarounds` action in CI.
3. Require temporary upstream workarounds to be declared in
   `.github/workarounds.toml` with a pinned issue URL, a
   `<pypi|npm>:<pkg>>=<version>` removal predicate (or `issue_only = true` with
   `reason_no_lock`), and the workaround `id` cited in source, verified by the
   shared `check-workarounds` action in CI.
4. Emit `BLOCK` or `NO FINDINGS` (plus optional non-blocking `NOTE` items).
   Every `BLOCK` must cite the file and rule or failing input and state a
   concrete test, command, or code observation that would prove the finding
   wrong.

## Verdict

These rules decide which findings block.

- **Base run**: A finding that code misbehaves shows its check run on `<base>`
  and on the change, with one line of output from each.
- **Existing and separate**: Behavior `<base>` already has does not block.
  Report it as a `NOTE`, unless the change adds a promise the behavior breaks;
  then the broken promise is the finding.
- **Unverified**: A gate nobody ran is unverified. Name the command that would
  run it. It holds the merge until someone runs it, and it does not make the
  verdict `BLOCK`.
- **Behavior defects**: A behavior defect blocks when a caller can reach it in
  a supported environment, or when it breaks a promise in the pull request
  description, a docstring, help text or the changelog. Otherwise it is a
  `NOTE`.
- **Checks and claims**: A weakened check, a rule written in a second place and
  a behavior claimed as tested with no test that bites block whether or not a
  caller reaches them.
