/**
 * diagram-viewer.js — zoom / pan / fit / reset / export controls for
 * every mermaid diagram on the page.
 *
 * The toolbar lives in a wrapper *around* the `.mermaid` element, not
 * inside it. This is intentional: mermaid (and sphinxcontrib-mermaid's
 * rerun loop) replaces `.mermaid`'s innerHTML with the rendered SVG,
 * which would wipe any child toolbar we appended. Attributes like
 * `data-dv-attached` survive innerHTML resets, but child elements do
 * not — hence the wrapper.
 *
 * If sphinxcontrib-mermaid has already wrapped `.mermaid` in
 * `.mermaid-container` (it does, to host the fullscreen button), we
 * reuse that container. Otherwise we create our own `.dv-wrap` wrapper.
 *
 * Deliberately does NOT add a fullscreen button — sphinxcontrib-mermaid
 * already adds its own.
 */
(function() {
  "use strict";

  var DEBUG = false;
  function log() {
    if (!DEBUG) return;
    try { console.log.apply(console,
      ['[diagram-viewer]'].concat([].slice.call(arguments))); } catch (e) {}
  }

  function ensureWrapper(mermaidEl) {
    // sphinxcontrib-mermaid wraps in .mermaid-container; reuse that if present.
    var parent = mermaidEl.parentElement;
    if (parent && parent.classList.contains('mermaid-container')) {
      parent.classList.add('dv-wrap');
      return parent;
    }
    if (parent && parent.classList.contains('dv-wrap')) {
      return parent;
    }
    // Otherwise wrap ourselves.
    var wrap = document.createElement('div');
    wrap.className = 'dv-wrap';
    parent.insertBefore(wrap, mermaidEl);
    wrap.appendChild(mermaidEl);
    return wrap;
  }

  function attach(svg) {
    var mermaidEl = svg.closest && svg.closest('.mermaid');
    if (!mermaidEl) {
      var p = svg.parentElement;
      while (p && !p.classList.contains('mermaid')) p = p.parentElement;
      mermaidEl = p;
    }
    if (!mermaidEl) return;
    if (mermaidEl.dataset.dvAttached) return;
    mermaidEl.dataset.dvAttached = '1';

    var wrap = ensureWrapper(mermaidEl);
    log('attach: wrap=' + wrap.className);

    // Viewport styles live on the wrapper so they survive any inner
    // innerHTML resets done by mermaid's render passes.
    wrap.style.position = 'relative';
    wrap.style.overflow = 'hidden';
    mermaidEl.style.cursor = 'grab';
    mermaidEl.style.height = '100%';
    mermaidEl.style.width  = '100%';
    mermaidEl.style.display = 'block';
    mermaidEl.style.overflow = 'hidden';

    // Toolbar lives on the wrapper, not on .mermaid — children of
    // .mermaid get wiped when mermaid re-renders.
    var toolbar = wrap.querySelector(':scope > .dv-toolbar');
    if (!toolbar) {
      toolbar = document.createElement('div');
      toolbar.className = 'dv-toolbar';
      toolbar.innerHTML = [
        '<button class="dv-zoom-in" title="Zoom in" type="button">+</button>',
        '<button class="dv-zoom-out" title="Zoom out" type="button">&minus;</button>',
        '<button class="dv-reset" title="Reset view" type="button">&#x21bb;</button>',
        '<button class="dv-fit" title="Fit to screen" type="button">&#x2922;</button>',
        '<button class="dv-fullscreen" title="Fullscreen" type="button">&#x26F6;</button>',
        '<button class="dv-export" title="Export SVG" type="button">&#x2913;</button>'
      ].join('');
      wrap.appendChild(toolbar);
    }

    var state = { scale: 1, tx: 0, ty: 0,
                  dragging: false, startX: 0, startY: 0 };

    // Look up the SVG dynamically each call — mermaid may re-render
    // and replace the node we attached to. Falls back to any SVG inside
    // the wrap if none is under .mermaid yet.
    function currentSvg() {
      return mermaidEl.querySelector('svg') || wrap.querySelector('svg');
    }

    function apply() {
      var s = currentSvg();
      if (!s) return;
      // Pin svg to its viewBox dimensions so transforms scale a
      // predictable box. Mermaid otherwise sets width="100%" plus
      // max-width, which makes the svg render at parent width — and
      // our scale() then multiplies that already-huge box, causing
      // overflow. Setting width/height attributes from viewBox is the
      // same fix kxray's viewer uses for graphviz svgs.
      var vb = s.getAttribute('viewBox');
      if (vb) {
        var p = vb.split(/[\s,]+/).map(parseFloat);
        if (p.length === 4 && p[2] > 0) {
          s.setAttribute('width',  p[2]);
          s.setAttribute('height', p[3]);
        }
      }
      s.style.maxWidth = 'none';
      s.style.transformOrigin = '0 0';
      s.style.position = 'absolute';
      s.style.top = '0';
      s.style.left = '0';
      s.style.transform =
        'translate(' + state.tx + 'px,' + state.ty + 'px) scale(' + state.scale + ')';
    }

    wrap.addEventListener('wheel', function(e) {
      e.preventDefault();
      var factor = e.deltaY > 0 ? 0.9 : 1.1;
      var rect = wrap.getBoundingClientRect();
      var mx = e.clientX - rect.left;
      var my = e.clientY - rect.top;
      state.tx = mx - (mx - state.tx) * factor;
      state.ty = my - (my - state.ty) * factor;
      state.scale *= factor;
      apply();
    }, { passive: false });

    wrap.addEventListener('mousedown', function(e) {
      if (e.target.closest('.dv-toolbar')) return;
      state.dragging = true;
      state.startX = e.clientX - state.tx;
      state.startY = e.clientY - state.ty;
      mermaidEl.style.cursor = 'grabbing';
      e.preventDefault();
    });
    window.addEventListener('mousemove', function(e) {
      if (!state.dragging) return;
      state.tx = e.clientX - state.startX;
      state.ty = e.clientY - state.startY;
      apply();
    });
    window.addEventListener('mouseup', function() {
      if (!state.dragging) return;
      state.dragging = false;
      mermaidEl.style.cursor = 'grab';
    });

    var lastTouchDist = 0;
    wrap.addEventListener('touchstart', function(e) {
      if (e.touches.length === 1) {
        state.dragging = true;
        state.startX = e.touches[0].clientX - state.tx;
        state.startY = e.touches[0].clientY - state.ty;
      } else if (e.touches.length === 2) {
        lastTouchDist = Math.hypot(
          e.touches[0].clientX - e.touches[1].clientX,
          e.touches[0].clientY - e.touches[1].clientY);
      }
    });
    wrap.addEventListener('touchmove', function(e) {
      e.preventDefault();
      if (e.touches.length === 1 && state.dragging) {
        state.tx = e.touches[0].clientX - state.startX;
        state.ty = e.touches[0].clientY - state.startY;
        apply();
      } else if (e.touches.length === 2) {
        var dist = Math.hypot(
          e.touches[0].clientX - e.touches[1].clientX,
          e.touches[0].clientY - e.touches[1].clientY);
        if (lastTouchDist > 0) {
          state.scale *= dist / lastTouchDist;
          apply();
        }
        lastTouchDist = dist;
      }
    }, { passive: false });
    wrap.addEventListener('touchend', function() {
      state.dragging = false;
      lastTouchDist = 0;
    });

    function bindBtn(cls, fn) {
      var btn = toolbar.querySelector(cls);
      if (btn) btn.addEventListener('click', function(e) {
        e.stopPropagation(); fn();
      });
    }
    bindBtn('.dv-zoom-in',  function() { state.scale *= 1.3; apply(); });
    bindBtn('.dv-zoom-out', function() { state.scale *= 0.7; apply(); });
    bindBtn('.dv-reset',    function() {
      state.scale = 1; state.tx = 0; state.ty = 0; apply();
    });
    bindBtn('.dv-fit',      function() { fitToViewport(); });
    bindBtn('.dv-fullscreen', function() {
      if (document.fullscreenElement) {
        document.exitFullscreen().then(function() {
          setTimeout(fitToViewport, 50);
        }).catch(function() {});
      } else {
        wrap.requestFullscreen().then(function() {
          // Fit after the wrap has resized to the screen. Multiple
          // attempts because browsers report new dimensions at slightly
          // different points during the transition.
          setTimeout(fitToViewport, 50);
          setTimeout(fitToViewport, 200);
          setTimeout(fitToViewport, 500);
        }).catch(function() {});
      }
    });
    bindBtn('.dv-export',   function() { exportSvg(); });

    function svgNativeSize() {
      var svg = currentSvg();
      if (!svg) return { w: 800, h: 600 };
      var vb = svg.getAttribute('viewBox');
      if (vb) {
        var p = vb.split(/[\s,]+/).map(parseFloat);
        if (p.length === 4 && p[2] > 0) return { w: p[2], h: p[3] };
      }
      var w = parseFloat(svg.getAttribute('width')) || 0;
      var h = parseFloat(svg.getAttribute('height')) || 0;
      if (w > 0 && h > 0) return { w: w, h: h };
      try {
        var bb = svg.getBBox();
        if (bb.width > 0) return { w: bb.x + bb.width + 10, h: bb.y + bb.height + 10 };
      } catch(e) {}
      return { w: 800, h: 600 };
    }

    function fitToViewport() {
      var dims = svgNativeSize();
      if (!dims.w || !dims.h) return;

      var topReserve = 46;   // clears toolbar
      var pad = 10;

      // Adapt wrap height to the diagram's aspect so each diagram
      // gets exactly the room it needs — tall sequence diagrams
      // grow, short wide ones stay short. Skip while fullscreen
      // (CSS pins :fullscreen to 100vh). Cap at MIN/MAX so absurd
      // diagrams stay manageable.
      if (!document.fullscreenElement) {
        var vpW0 = wrap.clientWidth || wrap.getBoundingClientRect().width;
        if (vpW0 > 0) {
          var availW0 = vpW0 - pad * 2;
          // height needed if width-fit at scale 1, plus chrome
          var natural = dims.h * (availW0 / dims.w) + topReserve + pad;
          var MIN = 360, MAX = 1100;
          wrap.style.height = Math.max(MIN, Math.min(natural, MAX)) + 'px';
        }
      }

      var vp = wrap.getBoundingClientRect();
      if (!vp.width || !vp.height) return;
      var availW = vp.width  - pad * 2;
      var availH = vp.height - pad - topReserve;
      var sc = Math.min(availW / dims.w, availH / dims.h, 2.0);
      state.scale = sc;
      state.tx = (vp.width  - dims.w * sc) / 2;
      state.ty = topReserve + (availH - dims.h * sc) / 2;
      apply();
    }

    function exportSvg() {
      var svg = currentSvg();
      if (!svg) return;
      var clone = svg.cloneNode(true);
      clone.style.transform = '';
      clone.style.position = '';
      clone.style.top = '';
      clone.style.left = '';
      var dims = svgNativeSize();
      clone.setAttribute('width', dims.w);
      clone.setAttribute('height', dims.h);
      var blob = new Blob(
        ['<?xml version="1.0"?>\n' + clone.outerHTML],
        { type: 'image/svg+xml' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = 'diagram.svg';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }

    setTimeout(fitToViewport, 100);
    setTimeout(fitToViewport, 500);
    setTimeout(fitToViewport, 1500);

    // Re-fit on fullscreen transitions — the wrap's height jumps to
    // 100vh (per CSS) and we need to scale the SVG to the new viewport.
    // Fire several times to ride out any layout settling after the
    // transition, since browsers report the new size at slightly
    // different points.
    document.addEventListener('fullscreenchange', function() {
      if (document.fullscreenElement !== wrap &&
          !(document.fullscreenElement && document.fullscreenElement.contains(wrap))) {
        // Either we're not the one fullscreening, or we just exited —
        // either way refit so the SVG re-centers in the original box.
      }
      setTimeout(fitToViewport, 50);
      setTimeout(fitToViewport, 200);
      setTimeout(fitToViewport, 500);
    });

    // Re-fit whenever mermaid re-renders the SVG (theme switch, async
    // processing). The .mermaid block's children get replaced; observe
    // it and re-fit on any childList change.
    var lastFit = 0;
    var renderObs = new MutationObserver(function() {
      var now = Date.now();
      if (now - lastFit < 50) return;  // debounce
      lastFit = now;
      setTimeout(fitToViewport, 50);
    });
    renderObs.observe(mermaidEl, { childList: true, subtree: true });
  }

  function scan() {
    var svgs = document.querySelectorAll('.mermaid svg');
    log('scan: svgs=' + svgs.length);
    svgs.forEach(attach);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }

  function start() {
    scan();
    var mo = new MutationObserver(function(muts) {
      for (var i = 0; i < muts.length; i++) {
        for (var j = 0; j < muts[i].addedNodes.length; j++) {
          var n = muts[i].addedNodes[j];
          if (n.nodeType !== 1) continue;
          if (n.tagName === 'svg' || n.tagName === 'SVG' ||
              (n.querySelector && n.querySelector('svg'))) {
            scan();
            return;
          }
        }
      }
    });
    mo.observe(document.body, { childList: true, subtree: true });

    var i = 0;
    var poll = setInterval(function() {
      i++;
      scan();
      if (i >= 25) clearInterval(poll);  // 25 × 200 ms = 5 s
    }, 200);
  }
})();
