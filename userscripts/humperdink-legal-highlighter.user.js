// ==UserScript==
// @name         Humperdink Legal Description Highlighter
// @namespace    loneoakfund.humperdink
// @version      1.2.0
// @description  Tints likely paragraph-start words in the Legal Description box. Visual only: never changes the text, the saved value, or the loan docs.
// @match        https://humperdink.loneoakfund.com/*
// @match        https://loneo-qa-lmsapp.6technology.com/*
// @match        https://beta-lmsapp.loneoakfund.com/*
// @grant        none
// @run-at       document-idle
// @downloadURL  https://loftools.azurewebsites.net/userscripts/humperdink-legal-highlighter.user.js
// @updateURL    https://loftools.azurewebsites.net/userscripts/humperdink-legal-highlighter.user.js
// ==/UserScript==

(function () {
  'use strict';

  // ---- Settings -----------------------------------------------------------
  // Whole words only, any capitalization. Each entry is a regex fragment.
  const WORDS = [
    // Takes in the number too: "Parcel 1:", "Parcel No. 2", "Parcel 3A".
    'Parcel(?:[ \\t]+(?:No\\.?[ \\t]*)?\\d+(?:-?[A-Z])?(?!\\w):?)?',
    'Excepting', 'Except', 'Beginning', 'Also',
    'Together[ \\t]+with', 'Commencing', 'Reserving', 'APN', "Assessor['\u2019]?s[ \\t]+Parcel"
  ];
  // Word is in the middle of a paragraph: may need a break before it.
  const NEEDS_LOOK = 'rgba(255, 190, 40, 0.50)';
  // Word already starts its own paragraph (blank line above it).
  const ALREADY_SPLIT = 'rgba(80, 180, 120, 0.20)';
  // -------------------------------------------------------------------------

  const FIELD_ID = 'txtLegalDescription';
  const LAYER_ID = 'lof-legal-highlight-layer';

  const any = '(?:' + WORDS.join('|') + ')';
  // Neighboring words ("ALSO EXCEPT", "EXCEPTING AND RESERVING") count as one highlight.
  const FINDER = new RegExp('\\b' + any + '(?:[ \\t]+(?:and[ \\t]+)?' + any + ')*(?!\\w)', 'gi');

  const COPIED_STYLES = [
    'fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'fontStretch',
    'fontKerning', 'fontFeatureSettings', 'fontVariant', 'lineHeight',
    'letterSpacing', 'wordSpacing', 'textTransform', 'textIndent', 'textAlign',
    'direction', 'tabSize', 'whiteSpace', 'wordBreak', 'overflowWrap',
    'paddingTop', 'paddingLeft', 'paddingBottom'
  ];

  const css = document.createElement('style');
  css.textContent = `
    #${LAYER_ID} {
      position: absolute; margin: 0; border: 0; overflow: hidden;
      box-sizing: border-box; background: transparent; color: transparent;
      pointer-events: none; user-select: none; -webkit-user-select: none;
      mix-blend-mode: multiply;
    }
    #${LAYER_ID} span { color: transparent; border-radius: 2px; }
    #${LAYER_ID} .look { background: ${NEEDS_LOOK}; }
    #${LAYER_ID} .split { background: ${ALREADY_SPLIT}; }
    @media print { #${LAYER_ID} { display: none; } }
  `;
  document.head.appendChild(css);

  let field = null;
  let layer = null;
  let lastText = null;

  function startsParagraph(textBefore) {
    return /^\s*$/.test(textBefore) || /\n[^\S\n]*\n\s*$/.test(textBefore);
  }

  function paint(text) {
    const out = document.createDocumentFragment();
    let pos = 0;
    for (const m of text.matchAll(FINDER)) {
      out.append(text.slice(pos, m.index));
      const span = document.createElement('span');
      span.className = startsParagraph(text.slice(0, m.index)) ? 'split' : 'look';
      span.textContent = m[0];
      out.append(span);
      pos = m.index + m[0].length;
    }
    out.append(text.slice(pos) + '\n');
    layer.replaceChildren(out);
  }

  function align() {
    const cs = getComputedStyle(field);
    for (const p of COPIED_STYLES) {
      if (layer.style[p] !== cs[p]) layer.style[p] = cs[p];
    }
    const box = {
      paddingRight: cs.paddingRight,
      left: field.offsetLeft + field.clientLeft + 'px',
      top: field.offsetTop + field.clientTop + 'px',
      width: field.clientWidth + 'px',
      height: field.clientHeight + 'px',
      display: field.offsetParent ? 'block' : 'none'
    };
    for (const p in box) {
      if (layer.style[p] !== box[p]) layer.style[p] = box[p];
    }
    layer.scrollTop = field.scrollTop;
    layer.scrollLeft = field.scrollLeft;
  }

  function refresh() {
    const current = document.getElementById(FIELD_ID);
    if (!current) {
      if (layer) layer.remove();
      field = layer = lastText = null;
      return;
    }
    if (current !== field || !layer || !layer.isConnected) {
      if (layer) layer.remove();
      field = current;
      lastText = null;
      layer = document.createElement('div');
      layer.id = LAYER_ID;
      layer.setAttribute('aria-hidden', 'true');
      field.insertAdjacentElement('afterend', layer);
      field.addEventListener('input', refresh);
      field.addEventListener('scroll', refresh);
    }
    if (field.value !== lastText) {
      lastText = field.value;
      paint(lastText);
    }
    align();
  }

  refresh();
  window.addEventListener('resize', refresh);
  // Catches changes that fire no event: UPPER / lower / Remove Line Breaks
  // buttons, the box auto-growing, and Humperdink reloading the form.
  setInterval(refresh, 250);
})();
