(sphinx-gp-mermaid-how-to)=

# How to

## Author a diagram

Write a diagram in a MyST fence. Describe the relationships in `:alt:` so readers can follow the diagram without seeing it.

```markdown
:::{mermaid}
:caption: How a request flows.
:alt: The browser sends a request to the CDN, which forwards it to the origin.
:name: request-flow
:responsive: fit

flowchart LR
    browser --> cdn --> origin
:::
```

`:caption:`, `:alt:`, `:name:`, `:class:`, and `:responsive:` are the directive's options; `:name:` gives the figure a cross-reference target. When you build through {py:func}`~gp_sphinx.config.merge_sphinx_config` with the extension in `extra_extensions`, plain {rst:dir}`mermaid` fences route to the same directive automatically (it sets `myst_fence_as_directive = ["mermaid"]`).

See {ref}`sphinx-gp-mermaid-reference` for the full option and config list.

## Choose the responsive policy

The `:responsive:` option controls the inline diagram.

- `fit` (default) scales the diagram to the column. On small screens, a wide diagram starts in the middle and scrolls sideways when shrinking it would make labels hard to read.
- `preserve` keeps the original SVG width at every screen size. A wide diagram starts at the left edge.

Use `preserve` for a dense diagram you want to scroll at its original size even on a desktop.

```markdown
:::{mermaid}
:caption: Dense architecture map.
:alt: subsystem ownership and data flow
:name: architecture-map
:responsive: preserve

flowchart LR
    api --> planner --> executor --> sinks
    planner --> cache
    executor --> audit
:::
```

## Read a wide diagram

Swipe sideways on the diagram or focus it and use the left and right arrow keys. A faded edge marks more content. Vertical swipes still scroll the article.

Tap a branch to open it in **Full view**, or use the button beside the caption. Try the {ref}`diagram gallery <sphinx-gp-mermaid-examples>`.

| Action | Controls | Keyboard |
| --- | --- | --- |
| Show the whole diagram, including after rotation | **Fit** | `0` |
| Return to the original scale | **Actual size** | `1` |
| Zoom | **+** or **−**, the mouse wheel, or a two-finger pinch | `+` or `-` |
| Pan | Drag the diagram or use the arrow buttons | Arrow keys |
| Return to the article | **Close diagram** | `Esc` |

When there's room, an overview shows the whole diagram. Drag the outlined rectangle to follow a branch, or tap a point in the overview to center it.

Double-tap to switch between the whole diagram and a closer view. Two fingers can pan and zoom together. A third finger has no separate command. Switching away from the window cancels the gesture. Closing the viewer returns focus to **Full view**.

The extension bundles the viewer script. Without JavaScript the inline diagram still follows the page theme, and wide diagrams scroll at their original width on small screens.

## Choose the layout and look

Mermaid 12 lays out flowchart, state, class, ER and requirement diagrams with ELK and draws most diagram types in the `neo` look, and the extension keeps both: {confval}`mermaid_layout` defaults to `elk` and {confval}`mermaid_look` defaults to `neo`. Both looks draw nodes, clusters and sequence actors with gp-furo's table hairline, flat, with no gradient or shadow. To return to Mermaid 11's layout and look, set:

```python
mermaid_layout = "dagre"
mermaid_look = "classic"
```

`mermaid_look` applies to every diagram type. `mermaid_layout` applies to the five diagram types above and leaves mindmaps on Mermaid's own layout, which ELK cannot render. A value Mermaid does not recognise does not fail the build: an unknown look renders as `neo` and an unknown layout as `dagre`. Either value changes the render cache key, so changing it re-renders every diagram.

## Install the renderer

Rendering shells out to [`mmdc`](https://github.com/mermaid-js/mermaid-cli), so the docs toolchain needs Node 22.13 or newer. The extension needs mermaid-cli 12 or newer. Install it as a dev dependency:

```console
$ pnpm add -D @mermaid-js/mermaid-cli
```

The extension finds `mmdc` from the {confval}`mermaid_cmd` config value, then `<confdir>/node_modules/.bin/mmdc`, then `PATH`. `mmdc` drives a headless Chrome through puppeteer — build-time rendering costs a Node and Chrome toolchain in CI, which consumers of your published docs never pay.

In a container, set `PUPPETEER_EXECUTABLE_PATH` to your Chrome (the generated puppeteer config keeps the `--no-sandbox` args), or point {confval}`mermaid_puppeteer_config` at your own config file.

## How rendering behaves

Each diagram renders twice — a light and a dark SVG — and CSS on `body[data-theme]` shows the matching one, so the theme toggle works with no JavaScript and no layout shift. The HTML figure carries `gp-sphinx-mermaid--fit` or `gp-sphinx-mermaid--preserve`, plus `data-mermaid-responsive`, `data-mermaid-width`, and `data-mermaid-height` attributes for downstream styling or audits. Rendered SVGs are cached by content hash under `<confdir>/_mermaid_cache`, which lives outside `_build` and survives `rm -rf docs/_build`, so a clean rebuild re-renders nothing unchanged.

If `mmdc` is missing or fails, the build still succeeds: the diagram degrades to its escaped source text with a single warning, and non-HTML builders emit a `[diagram: <alt>]` stand-in.
