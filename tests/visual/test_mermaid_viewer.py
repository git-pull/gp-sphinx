"""Exercise the Mermaid viewer against the built gallery and its real SVGs."""

from __future__ import annotations

import os

import pytest
from playwright.sync_api import Page, expect

pytestmark = pytest.mark.skipif(
    not os.environ.get("GP_SPHINX_VISUAL"),
    reason="Set GP_SPHINX_VISUAL=1 to run browser checks on the built docs",
)


def test_wide_preview_keeps_labels_readable(page: Page, http_server_url: str) -> None:
    """A wide diagram starts centered and scrolls independently of the page."""
    page.set_viewport_size({"width": 373, "height": 670})
    page.goto(f"{http_server_url}/packages/sphinx-gp-mermaid/examples/")
    drawing = page.get_by_role("img", name="Flowchart")
    assert drawing.locator("svg:visible").evaluate(
        """svg => parseFloat(getComputedStyle(svg.querySelector('.nodeLabel')).fontSize)
            * svg.getScreenCTM().a >= 13.99""",
    )
    for scheme in ("light", "dark"):
        page.emulate_media(color_scheme=scheme)
        assert drawing.locator("svg:visible").evaluate(
            """svg => {
                const rect = svg.querySelector('.node rect');
                const text = svg.querySelector('.edgeLabel p');
                const step = getComputedStyle(rect);
                const label = getComputedStyle(text);
                const height = el => el.getBoundingClientRect().height;
                return label.backgroundColor === step.fill &&
                    label.borderColor === step.stroke &&
                    label.borderWidth === step.strokeWidth &&
                    label.borderRadius === '0px' &&
                    Math.abs(height(text) - height(rect)) < 1;
            }""",
        )
    assert drawing.evaluate(
        "el => Math.abs(2 * el.scrollLeft + el.clientWidth - el.scrollWidth) <= 1",
    )
    assert drawing.evaluate("el => el.clientWidth < el.scrollWidth")
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    drawing.focus()
    page.keyboard.press("ArrowLeft")
    page.wait_for_function(
        """() => {
            const el = document.activeElement;
            return el.scrollLeft * 2 + el.clientWidth < el.scrollWidth - 1;
        }""",
        timeout=1000,
    )
    page.set_viewport_size({"width": 1440, "height": 900})
    expect(drawing).not_to_have_attribute("tabindex", "0", timeout=1000)
    assert drawing.evaluate("el => el.clientWidth === el.scrollWidth")


def test_full_view_keeps_the_diagram_and_returns_focus(
    page: Page,
    http_server_url: str,
) -> None:
    """Read a wide figure, fit it after rotation, and return to the article."""
    page.set_viewport_size({"width": 390, "height": 844})
    # A path-only cache still has the stylesheet from before Full view.
    page.route(
        "**/_static/css/sphinx_gp_mermaid.css*",
        lambda route: route.fulfill(content_type="text/css", body=""),
    )
    page.goto(f"{http_server_url}/packages/sphinx-gp-mermaid/examples/")
    figure = page.locator("figure").filter(has=page.get_by_role("img", name="Timeline"))
    trigger = figure.get_by_role("button", name="Full view")
    assert trigger.count() == 1
    assert trigger.evaluate(
        """button => {
            const icon = button.querySelector('svg').getBoundingClientRect();
            const text = document.createRange();
            text.selectNodeContents(button.lastChild);
            const label = text.getBoundingClientRect();
            return icon.right < label.left &&
                icon.top < label.bottom && label.top < icon.bottom;
        }""",
    )
    trigger.focus()
    trigger.press("Enter")
    dialog = page.get_by_role("dialog", name="Timeline")
    view = dialog.get_by_role("region")
    expect(dialog.get_by_role("img", name="Timeline")).to_be_visible()
    actual = dialog.get_by_role("button", name="Actual size")
    assert actual.evaluate(
        """button => {
            const text = document.createRange();
            text.selectNodeContents(button);
            const label = text.getBoundingClientRect();
            const box = button.getBoundingClientRect();
            return Math.min(label.left - box.left, box.right - label.right) >= 10;
        }""",
    )
    assert view.evaluate("el => el.scrollWidth > el.clientWidth")
    left = view.evaluate("el => el.scrollLeft")
    dialog.get_by_role("button", name="Pan right").click()
    assert view.evaluate("el => el.scrollLeft") > left
    view.hover()
    page.mouse.wheel(0, -100)
    expect(dialog.get_by_role("status")).to_have_text("125%", timeout=1000)
    actual.click()
    expect(dialog.get_by_role("status")).to_have_text("100%", timeout=1000)
    dialog.get_by_role("button", name="Fit").click()
    for width, height in [(390, 844), (844, 390)]:
        page.set_viewport_size({"width": width, "height": height})
        page.wait_for_function(
            """() => {
                const view = document.querySelector('dialog [role="region"]');
                return view.scrollWidth === view.clientWidth &&
                       view.scrollHeight === view.clientHeight;
            }""",
            timeout=1000,
        )
    view.focus()
    page.keyboard.press("+")
    assert view.evaluate("el => el.scrollHeight > el.clientHeight")
    page.keyboard.press("Escape")
    expect(trigger).to_be_focused(timeout=1000)
    expect(figure.get_by_role("img", name="Timeline")).to_be_visible()


def test_small_labels_and_overview(page: Page, http_server_url: str) -> None:
    """A Gantt chart opens above native size and the overview reaches both edges."""
    page.set_viewport_size({"width": 390, "height": 844})
    page.emulate_media(color_scheme="dark")
    page.goto(f"{http_server_url}/packages/sphinx-gp-mermaid/examples/")
    page.get_by_role("button", name="Full view — Gantt").click()
    dialog = page.get_by_role("dialog", name="Gantt")
    image = dialog.get_by_role("img", name="Gantt")
    assert image.locator("svg:visible").evaluate(
        """svg => Array.from(svg.querySelectorAll('text')).every(label =>
            parseFloat(getComputedStyle(label).fontSize) * svg.getScreenCTM().a >= 13.99
        )""",
    )
    overview = dialog.get_by_role("button", name="Center diagram")
    overview.click(position={"x": 5, "y": 5})
    view = dialog.get_by_role("region")
    assert view.evaluate("el => el.scrollLeft") == 0
    overview.click(
        position={"x": overview.evaluate("el => el.clientWidth - 5"), "y": 5}
    )
    assert view.evaluate(
        "el => Math.abs(el.scrollLeft + el.clientWidth - el.scrollWidth) <= 1",
    )
    dialog.get_by_role("button", name="Close diagram").click()
    expect(page.get_by_role("img", name="Gantt")).to_be_visible()


def test_drag_overview_frame(page: Page, http_server_url: str) -> None:
    """An off-center grab follows the pointer and stays put on release."""
    page.set_viewport_size({"width": 390, "height": 844})
    page.goto(f"{http_server_url}/packages/sphinx-gp-mermaid/examples/")
    page.get_by_role("button", name="Full view — Gantt").click()
    dialog = page.get_by_role("dialog", name="Gantt")
    overview = dialog.get_by_role("button", name="Center diagram")
    view = dialog.get_by_role("region")
    frame = overview.locator("span[aria-hidden]")
    box = frame.bounding_box()
    assert box is not None
    x, y = box["x"] + 12, box["y"] + 15
    left = view.evaluate("el => el.scrollLeft")
    ratio = view.evaluate("el => el.scrollWidth") / overview.evaluate(
        "el => el.clientWidth",
    )
    page.mouse.move(x, y)
    page.mouse.down()
    assert view.evaluate("el => el.scrollLeft") == left
    for distance in (15, 45, -25):
        page.mouse.move(x + distance, y, steps=3)
        assert view.evaluate("el => el.scrollLeft") == pytest.approx(
            left + distance * ratio,
            abs=2,
        )
    before_release = view.evaluate("el => el.scrollLeft")
    page.mouse.up()
    assert view.evaluate("el => el.scrollLeft") == before_release
    assert frame.evaluate(
        """el => new Promise(resolve => requestAnimationFrame(
            () => resolve(el.getBoundingClientRect().x)
        ))""",
    ) == pytest.approx(box["x"] - 25, abs=1)

    # Capture keeps the drag alive outside the thumbnail until focus is lost.
    page.mouse.down()
    page.mouse.move(2, y)
    assert view.evaluate("el => el.scrollLeft") == 0
    page.evaluate("window.dispatchEvent(new Event('blur'))")
    page.mouse.move(x, y)
    page.mouse.up()
    assert view.evaluate("el => el.scrollLeft") == 0
    overview.press("Enter")
    assert view.evaluate(
        "el => Math.abs(2 * el.scrollLeft + el.clientWidth - el.scrollWidth) <= 1",
    )


@pytest.mark.only_browser("chromium")
def test_pinch_and_blur(page: Page, http_server_url: str) -> None:
    """Drive simultaneous fingers with Chromium's touch input protocol."""
    page.set_viewport_size({"width": 390, "height": 844})
    session = page.context.new_cdp_session(page)
    session.send(
        "Emulation.setTouchEmulationEnabled", {"enabled": True, "maxTouchPoints": 5}
    )

    def touch(phase: str, *points: tuple[int, int, int]) -> None:
        session.send(
            "Input.dispatchTouchEvent",
            {
                "type": "touch" + phase,
                "touchPoints": [{"id": n, "x": x, "y": y} for n, x, y in points],
            },
        )

    page.goto(f"{http_server_url}/packages/sphinx-gp-mermaid/examples/")
    page.get_by_role("button", name="Full view — Timeline").click()
    dialog = page.get_by_role("dialog", name="Timeline")
    level = dialog.get_by_role("status", name="Zoom level")
    touch("Start", (1, 120, 320), (2, 240, 320))
    touch("Move", (1, 60, 320), (2, 300, 320))
    expect(level).to_have_text("200%", timeout=1000)
    view = dialog.get_by_role("region")
    left = view.evaluate("el => el.scrollLeft")
    touch("Start", (1, 60, 320), (2, 300, 320), (3, 100, 510))
    touch("Move", (1, 60, 320), (2, 300, 320), (3, 210, 520))
    touch("End", (1, 60, 320))
    assert view.evaluate("el => el.scrollLeft") == left
    page.evaluate("window.dispatchEvent(new Event('blur'))")
    touch("Move", (2, 220, 320), (3, 100, 540))
    touch("End")
    assert view.evaluate("el => el.scrollLeft") == left
    expect(level).to_have_text("200%", timeout=1000)
    assert page.evaluate("visualViewport.scale") == 1
