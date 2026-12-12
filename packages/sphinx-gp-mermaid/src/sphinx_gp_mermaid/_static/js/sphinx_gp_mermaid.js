/* The article keeps native scrolling and page zoom. Only the open viewer owns gestures. */
(() => {
  "use strict";

  if (!window.HTMLDialogElement?.prototype.showModal || !window.ResizeObserver) return;

  const prefix = "gp-sphinx-mermaid__";
  const maxScale = 8;
  const step = 1.25;
  const minLabelRem = 0.875;

  function icon(path) {
    return `<svg aria-hidden="true" viewBox="0 0 20 20" width="18" height="18" fill="none"
      stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
      <path d="${path}"/></svg>`;
  }

  function fraction(element, { x, y }) {
    const box = element.getBoundingClientRect();
    return { u: (x - box.left) / box.width, v: (y - box.top) / box.height };
  }

  function smallestLabel(drawing) {
    // Mermaid mixes SVG text and HTML labels, sometimes in the same diagram.
    const variant = Array.from(drawing.children).find(layer => layer.getClientRects().length);
    let smallest = Infinity;
    for (const label of (variant || drawing).querySelectorAll("text, tspan, .nodeLabel, foreignObject p")) {
      const size = parseFloat(getComputedStyle(label).fontSize);
      if (size && label.textContent.trim()) smallest = Math.min(smallest, size);
    }
    return smallest;
  }

  function preview(figure, drawing, width) {
    const fit = figure.dataset.mermaidResponsive === "fit";
    let middle = fit ? 0.5 : 0;
    let measured = false;

    function track() {
      if (!figure.contains(drawing)) return;
      const { scrollLeft, scrollWidth, clientWidth } = drawing;
      const more = scrollWidth - clientWidth;
      drawing.toggleAttribute("data-more-left", scrollLeft > 1);
      drawing.toggleAttribute("data-more-right", scrollLeft < more - 1);
      if (more > 0) middle = (scrollLeft + clientWidth / 2) / scrollWidth;
    }

    function layout() {
      if (!figure.contains(drawing) || !drawing.clientWidth) return;
      if (fit && !measured) {
        const units = width / smallestLabel(drawing);
        figure.style.setProperty("--gp-sphinx-mermaid-readable-width", units * minLabelRem + "rem");
        measured = true;
      }
      if (drawing.scrollWidth > drawing.clientWidth) {
        drawing.tabIndex = 0;
        drawing.scrollLeft = middle * drawing.scrollWidth - drawing.clientWidth / 2;
      } else {
        drawing.removeAttribute("tabindex");
      }
      track();
    }

    drawing.addEventListener("scroll", track);
    new ResizeObserver(layout).observe(drawing);
    layout();
  }

  function openViewer(drawing, trigger, title, { width, height }, middle) {
    const dialog = document.createElement("dialog");
    dialog.className = prefix + "viewer";
    dialog.setAttribute("aria-label", title);
    dialog.innerHTML = `
      <div class="gp-sphinx-mermaid__heading">
        <span></span>
        <button type="button" data-action="close" aria-label="Close diagram" title="Close (Esc)" autofocus>
          ${icon("M4 4l12 12M4 16L16 4")}
        </button>
      </div>
      <div class="gp-sphinx-mermaid__viewport" role="region" tabindex="0"
           aria-label="Diagram view" aria-description="Arrow keys pan. Plus and minus zoom. Zero fits the diagram."></div>
      <div class="gp-sphinx-mermaid__overview">
        <button type="button" aria-label="Center diagram" title="Drag the frame or select a point to center" hidden>
          <span aria-hidden="true"></span>
        </button>
      </div>
      <div class="gp-sphinx-mermaid__controls">
        <div role="group" aria-label="Pan">
          <button type="button" data-action="left" aria-label="Pan left" title="Pan left">${icon("M17 10H3m6-6-6 6 6 6")}</button>
          <button type="button" data-action="right" aria-label="Pan right" title="Pan right">${icon("M3 10h14m-6-6 6 6-6 6")}</button>
          <button type="button" data-action="up" aria-label="Pan up" title="Pan up">${icon("M10 17V3m-6 6 6-6 6 6")}</button>
          <button type="button" data-action="down" aria-label="Pan down" title="Pan down">${icon("M10 3v14m-6-6 6 6 6-6")}</button>
        </div>
        <div class="gp-sphinx-mermaid__scale">
          <div role="group" aria-label="Diagram size">
            <button type="button" data-action="fit" aria-label="Fit to screen" title="Fit to screen (0)">Fit</button>
            <button type="button" data-action="actual" title="Actual size (1)">Actual size</button>
          </div>
          <div role="group" aria-label="Zoom">
            <button type="button" data-action="out" aria-label="Zoom out" title="Zoom out (−)">${icon("M3 10h14")}</button>
            <output aria-label="Zoom level"></output>
            <button type="button" data-action="in" aria-label="Zoom in" title="Zoom in (+)">${icon("M3 10h14M10 3v14")}</button>
          </div>
        </div>
      </div>`;
    dialog.querySelector("span").textContent = title;
    const view = dialog.querySelector('[role="region"]');
    const level = dialog.querySelector("output");
    const buttons = Object.fromEntries(
      Array.from(dialog.querySelectorAll("[data-action]"), b => [b.dataset.action, b]),
    );

    // The viewer and the article share the live SVG and its document IDs.
    const space = document.createElement("div");
    space.style.height = drawing.getBoundingClientRect().height + "px";
    drawing.removeAttribute("tabindex");
    trigger.focus({ preventScroll: true });
    document.body.append(dialog);
    dialog.showModal();
    drawing.replaceWith(space);
    view.append(drawing);
    const lifetime = new AbortController();
    const { signal } = lifetime;
    const overview = makeOverview(view, drawing, width / height, signal);

    function close() {
      if (signal.aborted) return;
      lifetime.abort();
      resize.disconnect();
      space.replaceWith(drawing);
      dialog.close();
      dialog.remove();
      if (trigger.isConnected) trigger.focus({ preventScroll: true });
    }
    dialog.addEventListener("close", close);
    window.addEventListener("beforeprint", close, { signal });
    window.addEventListener("pagehide", close, { signal });
    document.addEventListener("gp-sphinx:navigated", close, { signal });

    // Measure the box without the scrollbars that disappear when the drawing fits.
    function fitScale(box) {
      return Math.min(box.width / width, box.height / height, maxScale);
    }
    let previous = view.getBoundingClientRect();
    let fit = fitScale(previous);
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
    const readable = minLabelRem * rem / smallestLabel(drawing);
    let fitting = fit >= readable;
    let scale = 1;

    function center() {
      const box = view.getBoundingClientRect();
      return { x: box.left + view.clientWidth / 2, y: box.top + view.clientHeight / 2 };
    }

    function update() {
      middle = fraction(drawing, center());
      const { scrollLeft, scrollTop, scrollWidth, scrollHeight, clientWidth, clientHeight } = view;
      buttons.left.ariaDisabled = String(scrollLeft <= 0);
      buttons.right.ariaDisabled = String(scrollLeft + clientWidth >= scrollWidth - 1);
      buttons.up.ariaDisabled = String(scrollTop <= 0);
      buttons.down.ariaDisabled = String(scrollTop + clientHeight >= scrollHeight - 1);
      overview.track();
    }

    function zoom(next, fixed = middle, at = center()) {
      scale = Math.max(Math.min(1, fit), Math.min(next, maxScale));
      view.style.setProperty("--gp-sphinx-mermaid-width", width * scale + "px");
      const box = drawing.getBoundingClientRect();
      view.scrollBy(box.left + fixed.u * box.width - at.x, box.top + fixed.v * box.height - at.y);
      level.value = Math.round(scale * 100) + "%";
      buttons.out.ariaDisabled = String(scale <= Math.min(1, fit));
      buttons.in.ariaDisabled = String(scale >= maxScale);
      buttons.fit.ariaPressed = String(fitting);
      buttons.actual.ariaPressed = String(!fitting && scale === 1);
      overview.layout();
      update();
    }

    function act(action) {
      if (buttons[action].ariaDisabled === "true") return;
      switch (action) {
        case "close": return close();
        case "left": return view.scrollBy(-view.clientWidth / 2, 0);
        case "right": return view.scrollBy(view.clientWidth / 2, 0);
        case "up": return view.scrollBy(0, -view.clientHeight / 2);
        case "down": return view.scrollBy(0, view.clientHeight / 2);
      }
      fitting = action === "fit";
      if (fitting) zoom(fit);
      else if (action === "actual") zoom(1);
      else zoom(scale * (action === "in" ? step : 1 / step));
    }
    for (const [action, button] of Object.entries(buttons)) {
      button.addEventListener("click", () => act(action));
    }
    const keys = new Map(Object.entries({
      ArrowLeft: "left", ArrowRight: "right", ArrowUp: "up", ArrowDown: "down",
      "+": "in", "=": "in", "-": "out", "0": "fit", "1": "actual",
    }));
    dialog.addEventListener("keydown", event => {
      // Sphinx binds Escape, slash and optionally the arrow keys to the page.
      event.stopPropagation();
      const action = keys.get(event.key);
      if (!action || event.defaultPrevented || event.isComposing ||
          event.altKey || event.ctrlKey || event.metaKey || (event.shiftKey && event.key !== "+")) return;
      event.preventDefault();
      act(action);
    });
    view.addEventListener("scroll", update);
    view.addEventListener("wheel", event => {
      // Leave modified wheel gestures to the browser, including page zoom.
      if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey ||
          !event.deltaY || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
      event.preventDefault();
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? view.clientHeight : 1;
      const turns = Math.max(-3, Math.min(3, -event.deltaY * unit / 100));
      fitting = false;
      zoom(scale * step ** turns, fraction(drawing, event), event);
    }, { passive: false });

    const resetPointers = gestures(view, signal, {
      start: point => ({ fixed: fraction(drawing, point), scale }),
      pinch: (start, factor, point) => {
        fitting = false;
        zoom(start.scale * factor, start.fixed, point);
      },
      doubleTap: point => {
        fitting = scale > fit * 1.01;
        zoom(fitting ? fit : Math.max(1, readable, scale * 2), fraction(drawing, point), point);
      },
    });
    zoom(fitting ? fit : Math.max(1, readable));
    const resize = new ResizeObserver(() => {
      const box = view.getBoundingClientRect();
      if (previous.width === box.width && previous.height === box.height) return;
      previous = box;
      resetPointers();
      fit = fitScale(box);
      zoom(fitting ? fit : scale);
    });
    resize.observe(view, { box: "border-box" });
  }

  function makeOverview(view, drawing, aspect, signal) {
    const slot = view.nextElementSibling;
    const map = slot.querySelector("button");
    const frame = map.querySelector("span");
    let drag, moved;

    function centeredAt({ u, v }) {
      return {
        left: u * view.scrollWidth - view.clientWidth / 2,
        top: v * view.scrollHeight - view.clientHeight / 2,
      };
    }

    map.addEventListener("pointerdown", event => {
      if (!event.isPrimary || event.button !== 0 || drag) return;
      map.focus({ preventScroll: true });
      map.setPointerCapture(event.pointerId);
      moved = false;
      // Measure once. Dragging from the frame keeps the original grab point.
      const box = frame.getBoundingClientRect();
      const origin = event.target === frame
        ? { left: view.scrollLeft, top: view.scrollTop }
        : centeredAt(fraction(map, event));
      drag = {
        id: event.pointerId, x: event.clientX, y: event.clientY,
        scaleX: view.clientWidth / box.width, scaleY: view.clientHeight / box.height,
        ...origin,
      };
    });
    map.addEventListener("pointermove", event => {
      if (drag?.id !== event.pointerId) return;
      const dx = event.clientX - drag.x;
      const dy = event.clientY - drag.y;
      if (!moved && Math.hypot(dx, dy) < 3) return;
      moved = true;
      view.scrollTo({
        left: drag.left + dx * drag.scaleX,
        top: drag.top + dy * drag.scaleY,
        behavior: "instant",
      });
    });
    function endDrag(event) {
      if (!drag || (event?.pointerId != null && event.pointerId !== drag.id)) return;
      if (event?.type !== "pointerup") moved = true;
      if (map.hasPointerCapture(drag.id)) map.releasePointerCapture(drag.id);
      drag = null;
    }
    for (const type of ["pointerup", "pointercancel", "lostpointercapture", "blur"]) {
      map.addEventListener(type, endDrag);
    }
    window.addEventListener("blur", endDrag, { signal });
    document.addEventListener("visibilitychange", endDrag, { signal });
    map.addEventListener("click", event => {
      // Ignore the click synthesized after a drag, but keep keyboard activation.
      if (event.detail && moved) return;
      view.scrollTo(centeredAt(event.detail ? fraction(map, event) : { u: 0.5, v: 0.5 }));
    });

    function layout() {
      endDrag();
      const spare = (view.clientHeight - drawing.offsetHeight) / 2 - 24;
      slot.style.setProperty("--gp-sphinx-mermaid-spare", Math.max(0, spare) + "px");
      const width = Math.min(slot.clientWidth, slot.clientHeight * aspect);
      const fits = view.scrollWidth <= view.clientWidth && view.scrollHeight <= view.clientHeight;
      const hide = fits || width < 44 || width / aspect < 44;
      if (hide && document.activeElement === map) view.focus({ preventScroll: true });
      map.hidden = hide;
      if (map.hidden) return;
      map.style.width = width + "px";
      frame.style.width = 100 * view.clientWidth / view.scrollWidth + "%";
      frame.style.height = 100 * view.clientHeight / view.scrollHeight + "%";
      if (map.childElementCount > 1) return;
      // Separate shadow trees keep the thumbnail's SVG IDs and marker URLs local.
      for (const variant of drawing.children) {
        const layer = document.createElement("span");
        layer.className = variant.className;
        layer.inert = true;
        const svg = variant.querySelector("svg").cloneNode(true);
        svg.style.cssText = "display:block;width:100%;height:auto";
        for (const p of svg.querySelectorAll("p")) p.style.margin = "0";
        layer.attachShadow({ mode: "closed" }).append(svg);
        map.append(layer);
      }
    }

    function track() {
      if (map.hidden) return;
      const x = 100 * view.scrollLeft / view.clientWidth;
      const y = 100 * view.scrollTop / view.clientHeight;
      frame.style.transform = `translate(${x}%, ${y}%)`;
    }
    return { layout, track };
  }

  function gestures(view, signal, { start, pinch, doubleTap }) {
    const contacts = new Map();
    let origin, lastTap, moved;

    function reset() {
      for (const id of contacts.keys()) {
        if (view.hasPointerCapture(id)) view.releasePointerCapture(id);
      }
      contacts.clear();
      lastTap = origin = null;
    }

    function pair() {
      const [a, b] = contacts.values();
      return {
        x: (a.x + b.x) / 2, y: (a.y + b.y) / 2,
        distance: Math.max(12, Math.hypot(a.x - b.x, a.y - b.y)),
      };
    }

    // Only the first two contacts steer. Rebase when either lifts to avoid jumps.
    function rebase() {
      if (contacts.size >= 2) {
        const point = pair();
        origin = { ...start(point), distance: point.distance };
      } else if (contacts.size) {
        const [point] = contacts.values();
        origin = { ...point, left: view.scrollLeft, top: view.scrollTop };
      }
    }

    view.addEventListener("pointerdown", event => {
      if (event.button !== 0 || event.target.closest("a, button")) return;
      const box = view.getBoundingClientRect();
      if (event.clientX >= box.left + view.clientWidth || event.clientY >= box.top + view.clientHeight) return;
      view.focus({ preventScroll: true });
      view.setPointerCapture(event.pointerId);
      contacts.set(event.pointerId, { x: event.clientX, y: event.clientY });
      moved = contacts.size > 1;
      if (moved) lastTap = null;
      if (contacts.size <= 2) rebase();
    });
    view.addEventListener("pointermove", event => {
      if (!contacts.has(event.pointerId)) return;
      const point = { x: event.clientX, y: event.clientY };
      contacts.set(event.pointerId, point);
      if (contacts.size >= 2) {
        const [a, b] = contacts.keys();
        if (event.pointerId !== a && event.pointerId !== b) return;
        const current = pair();
        pinch(origin, current.distance / origin.distance, current);
      } else {
        const dx = point.x - origin.x;
        const dy = point.y - origin.y;
        if (!moved && Math.hypot(dx, dy) < 5) return;
        moved = true;
        view.scrollTo(origin.left - dx, origin.top - dy);
      }
    });
    function lift(event) {
      const [a, b] = contacts.keys();
      if (!contacts.delete(event.pointerId)) return;
      if (!moved && event.type === "pointerup") {
        const point = { x: event.clientX, y: event.clientY, time: event.timeStamp };
        if (lastTap && point.time - lastTap.time < 350 &&
            Math.hypot(point.x - lastTap.x, point.y - lastTap.y) < 24) {
          doubleTap(point);
          lastTap = null;
        } else {
          lastTap = point;
        }
      } else {
        lastTap = null;
      }
      if (event.pointerId === a || event.pointerId === b) rebase();
    }
    for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) {
      view.addEventListener(type, lift);
    }
    view.addEventListener("blur", reset);
    window.addEventListener("blur", reset, { signal });
    document.addEventListener("visibilitychange", reset, { signal });
    return reset;
  }

  function enhance() {
    for (const figure of document.querySelectorAll("figure.gp-sphinx-mermaid")) {
      const drawing = figure.querySelector("." + prefix + "drawing");
      const box = drawing?.querySelector("svg")?.viewBox.baseVal;
      if (!box?.width || !box.height || figure.querySelector("." + prefix + "open")) continue;
      preview(figure, drawing, box.width);
      const title = figure.querySelector("figcaption")?.textContent ||
        drawing.getAttribute("aria-label") || drawing.querySelector("svg > title")?.textContent || "Diagram";
      const trigger = document.createElement("button");
      trigger.type = "button";
      trigger.className = prefix + "open";
      trigger.setAttribute("aria-haspopup", "dialog");
      trigger.setAttribute("aria-label", "Full view — " + title);
      trigger.innerHTML = icon("M3 8V3h5m4 0h5v5m0 4v5h-5m-4 0H3v-5") + "Full view";
      drawing.after(trigger);
      trigger.addEventListener("click", () => {
        const u = (drawing.scrollLeft + drawing.clientWidth / 2) / drawing.scrollWidth;
        openViewer(drawing, trigger, title, box, { u, v: 0 });
      });
      drawing.addEventListener("click", event => {
        if (event.defaultPrevented || event.target.closest("dialog, a, button") ||
            event.metaKey || event.ctrlKey || event.shiftKey || event.altKey ||
            !window.getSelection().isCollapsed) return;
        const svg = event.target.closest("." + prefix + "variant > svg");
        if (svg) openViewer(drawing, trigger, title, box, fraction(svg, event));
      });
    }
  }

  enhance();
  document.addEventListener("gp-sphinx:navigated", enhance);
})();
