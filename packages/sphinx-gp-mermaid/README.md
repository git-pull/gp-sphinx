# sphinx-gp-mermaid

Build-time Mermaid diagrams for Sphinx. Fenced `mermaid` blocks render to
inline `<svg>` during the build via `mmdc`
([@mermaid-js/mermaid-cli](https://github.com/mermaid-js/mermaid-cli)).
The browser needs no Mermaid runtime.

Each diagram is rendered twice — a light and a dark variant — and both are
inlined, toggled by CSS on `body[data-theme]`. Diagrams paint with the page,
follow the theme toggle without JavaScript, and survive SPA navigation as
live DOM.

## Install

```console
$ pip install sphinx-gp-mermaid
```

## Usage

Enable the extension in `conf.py`:

```python
extensions = ["sphinx_gp_mermaid"]
```

With gp-sphinx, opt in via `merge_sphinx_config`:

```python
config = merge_sphinx_config(
    extra_extensions=["sphinx_gp_mermaid"],
)
```

Author diagrams as MyST fences:

````markdown
:::{mermaid}
:caption: How it flows.
:alt: a request flowing through two steps
:name: request-flow
:responsive: fit

flowchart LR
    a --> b
:::
````

`fit` scales diagrams to the content column by default. On small screens,
wide diagrams scroll sideways to keep labels readable. Use
`:responsive: preserve` to keep the original SVG width on every screen.

Select **Full view** to fit the whole diagram, pan, or zoom with buttons,
the keyboard, or touch. The extension bundles the viewer script. Without
JavaScript, you can still read and scroll the inline diagram.

## Renderer toolchain

Rendering shells out to `mmdc`, resolved from the `mermaid_cmd` config value,
then `<confdir>/node_modules/.bin/mmdc`, then `PATH`. It needs
`@mermaid-js/mermaid-cli` 12 or newer, which needs Node.js 22.13 or newer.
Install it in the docs toolchain:

```console
$ pnpm add -D @mermaid-js/mermaid-cli
```

When the renderer is unavailable the build still succeeds: diagrams degrade
to their source text with a single warning.

## Layout and look

Diagrams use Mermaid 12's ELK layout and `neo` look, drawn with gp-furo's
hairline border: a flat, pale outline with no gradient or shadow, as on
gp-furo tables and admonitions. Two config values opt back into Mermaid 11's
layout and look.

`mermaid_layout` (default `"elk"`) takes `"elk"` or `"dagre"` and applies to
flowchart, state, class, ER and requirement diagrams. `mermaid_look` (default
`"neo"`) takes `"neo"`, `"classic"` or `"handDrawn"` and applies to every
diagram type. In `conf.py`:

```python
mermaid_layout = "dagre"
mermaid_look = "classic"
```

Mindmaps keep Mermaid's own layout whatever `mermaid_layout` says. Both values
are part of the render cache key, so changing either re-renders every diagram.

## Documentation

See the [full documentation](https://gp-sphinx.git-pull.com/packages/sphinx-gp-mermaid/)
for directive options, theming, caching, and CI setup.
