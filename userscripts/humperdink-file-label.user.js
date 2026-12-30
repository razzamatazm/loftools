// ==UserScript==
// @name         Humperdink: print file label (print dialog)
// @namespace    local.humperdink-labels
// @version      1.4.1
// @description  Prints the file name and city or county using the print dialog
// @match        https://humperdink.loneoakfund.com/Loans/Details/*
// @match        https://loneo-qa-lmsapp.6technology.com/Loans/Details/*
// @match        https://beta-lmsapp.loneoakfund.com/Loans/Details/*
// @grant        unsafeWindow
// @noframes
// @run-at       document-idle
// @downloadURL  https://loftools.azurewebsites.net/userscripts/humperdink-file-label.user.js
// @updateURL    https://loftools.azurewebsites.net/userscripts/humperdink-file-label.user.js
// ==/UserScript==
(() => {
  'use strict';
  // Lays the label out on a 17 x 87 mm page (DK-1203) and opens the browser's print dialog.
  // The page is upright like the driver's own size, with the text turned to run down its length.
  const printDialog = label => new Promise((resolve, reject) => {
    const frame = document.createElement('iframe');
    frame.setAttribute('aria-hidden', 'true');
    frame.style.cssText = 'position:fixed;left:-9999px;top:0;width:17mm;height:87mm;border:0';
    frame.srcdoc = `<!DOCTYPE html><html><head><title>File label</title><style>
      @page { size: 17mm 87mm; margin: 0 }
      html, body { margin: 0; padding: 0; background: #fff }
      body { width: 17mm; height: 86.5mm; writing-mode: vertical-rl; text-orientation: sideways; overflow: hidden; display: flex; flex-direction: column;
             align-items: center; justify-content: center; color: #000;
             font: 12pt "Times New Roman", Times, serif; white-space: nowrap }
      #top { font-weight: bold; text-align: center; white-space: pre }
    </style></head><body><div id="top"></div><div id="bottom"></div></body></html>`;
    frame.onload = () => {
      try {
        const win = frame.contentWindow, doc = frame.contentDocument;
        const rows = [['top', label.lines.join('\n').toUpperCase(), label.namePt], ['bottom', label.city, label.cityPt]];
        for (const [id, text, pt] of rows) {
          const el = doc.getElementById(id);
          el.textContent = text;
          el.style.fontSize = `${pt}pt`;
          el.style.lineHeight = `${label.leading}pt`;
        }
        win.addEventListener('afterprint', () => { setTimeout(() => frame.remove(), 1000); resolve(); }, { once: true });
        win.focus();
        win.print();
      } catch (e) { frame.remove(); reject(e); }
    };
    document.body.append(frame);
  });
  // The browser doesn't say whether they printed or cancelled, so there's no message.
  const send = label => printDialog(label).then(() => '');
  // Label text prints at 12 pt. A file name too wide for one line wraps to two at full size,
  // or breaks where the user pressed Enter. Text only shrinks if it still doesn't fit.
  const WIDE = 227; // printable width in points
  const pen = document.createElement('canvas').getContext('2d');
  const widthAt12 = (text, bold) => {
    pen.font = `${bold ? 'bold ' : ''}100px "Times New Roman", Times, serif`;
    return pen.measureText(text).width * 0.12;
  };
  const nameWidth = text => widthAt12(text.toUpperCase(), true);
  // 12, or the half point that fits, or 0 when that would be under 7.
  const sizeFor = width => {
    const pt = width <= WIDE ? 12 : Math.floor(WIDE / width * 24) / 2;
    return pt < 7 ? 0 : pt;
  };
  const wrap = name => {
    const words = name.split(' ');
    if (name.includes('\n') || nameWidth(name) <= WIDE || words.length < 2) return name.split('\n');
    const widest = lines => Math.max(...lines.map(nameWidth));
    return words.slice(1).map((w, i) => [words.slice(0, i + 1).join(' '), words.slice(i + 1).join(' ')])
      .reduce((best, lines) => widest(lines) < widest(best) ? lines : best);
  };
  const layout = (name, city) => {
    const lines = wrap(name);
    return { lines, city, leading: lines.length > 1 ? 12.5 : 14.2,
      namePt: sizeFor(Math.max(...lines.map(nameWidth))), cityPt: sizeFor(widthAt12(city, false)) };
  };

  const fileName = title => title.replace(/\s+-\s+Details\s*$/, '').trim();

  // "1670 Electric Avenue,  <br/>Venice,  CA 90291, Los Angeles" -> { city, state, county }
  const parse = address => {
    const line = (String(address || '').split(/<br\s*\/?>/i)[1] || '').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ');
    const m = line.match(/^\s*(.+?)\s*,\s*([A-Z]{2})\b\s*[\d-]*\s*(?:,\s*(.*?))?\s*$/);
    return m && { city: m[1], state: m[2], county: (m[3] || '').replace(/\s+County$/i, '') };
  };

  const unique = list => [...new Map(list.map(v => [v.toLowerCase(), v])).values()];
  const join = l => l.length < 3 ? l.join(' and ') : `${l.slice(0, -1).join(', ')}, and ${l[l.length - 1]}`;

  // One city: "Venice, CA". Several cities: "Los Angeles County", or
  // "San Diego and Los Angeles Counties" in parcel order.
  const locationLine = rows => {
    const props = [...rows].sort((a, b) => a.PropertyOrder - b.PropertyOrder).map(r => parse(r.Address));
    if (!props.length) throw new Error('No property found on this page');
    const bad = props.findIndex(p => !p);
    if (bad >= 0) throw new Error(`Can't read the city for property ${bad + 1}`);
    const cities = unique(props.map(p => `${p.city}, ${p.state}`));
    if (cities.length === 1) return cities[0];
    const none = props.findIndex(p => !p.county);
    if (none >= 0) throw new Error(`Property ${none + 1} has no county`);
    const counties = unique(props.map(p => p.county));
    return `${join(counties)} ${counties.length > 1 ? 'Counties' : 'County'}`;
  };

  const gridRows = () => unsafeWindow.jQuery('#PropertiesGrid').jqxGrid('getrows') || [];

  // Toolbar button styled like its neighbours. It leaves out their data-url and
  // lending-controls-button attributes so Humperdink's own handlers ignore it.
  const btn = document.createElement('div');
  btn.id = 'btn_PrintFileLabel';
  btn.className = 'Lending-ToolBarButton jqx-rc-all jqx-rc-all-Lending jqx-button jqx-button-Lending ' +
    'jqx-widget jqx-widget-Lending jqx-fill-state-normal jqx-fill-state-normal-Lending';
  btn.setAttribute('role', 'button');
  btn.setAttribute('aria-label', 'Print file label');
  const icon = document.createElement('span');
  btn.append(icon);
  const note = document.createElement('div');
  note.setAttribute('role', 'status');
  note.style.cssText = 'position:fixed;right:20px;bottom:20px;z-index:99999;padding:10px 16px;border-radius:6px;' +
    'color:#fff;font:600 14px sans-serif;box-shadow:0 2px 8px rgba(0,0,0,.35);max-width:360px;display:none';

  let timer;
  const show = (glyph, color, title) => {
    icon.className = `fa ${glyph} fa-3x Lending-ToolBarTitle`;
    icon.style.cssText = 'float:none' + (color ? `;color:${color}` : '');
    btn.title = title;
  };
  const idle = () => { show('fa-tag', '', 'Print file label'); note.style.display = 'none'; };
  const done = (text, ok) => {
    show(ok ? 'fa-check' : 'fa-exclamation-triangle', ok ? '#2e7d32' : '#b3261e', text);
    note.textContent = text;
    note.style.background = ok ? '#2e7d32' : '#b3261e';
    note.style.display = 'block';
    clearTimeout(timer);
    timer = setTimeout(idle, ok ? 3000 : 7000);
  };

  // Pop-up for checking and editing the label. A shadow root keeps Humperdink's styles out.
  const host = document.createElement('div');
  const root = host.attachShadow({ mode: 'open' });
  root.innerHTML = `<style>
      dialog { border: 0; border-radius: 10px; padding: 22px 24px; width: 470px; max-width: 94vw; box-sizing: border-box;
               color: #222; background: #fff; font: 14px/1.4 "Segoe UI", system-ui, sans-serif; box-shadow: 0 12px 40px rgba(0,0,0,.35) }
      dialog::backdrop { background: rgba(0,0,0,.45) }
      h2 { margin: 0 0 14px; font-size: 18px }
      label { display: block; margin-bottom: 12px; font-weight: 600 }
      input, textarea { display: block; width: 100%; box-sizing: border-box; margin-top: 4px; padding: 8px 10px; font: inherit; font-weight: 400;
              color: #222; background: #fff; border: 1px solid #8a8a8a; border-radius: 6px }
      textarea { resize: none }
      small { display: block; margin-top: 4px; font-weight: 400; color: #555 }
      #preview { width: 420px; max-width: 100%; height: 82px; box-sizing: border-box; margin: 4px auto 0; border: 1px solid #bbb;
                 border-radius: 4px; background: #fff; color: #000; display: flex; flex-direction: column; align-items: center;
                 justify-content: center; overflow: hidden; white-space: nowrap; font: 20.4px/24px "Times New Roman", Times, serif }
      #p1 { font-weight: 700; text-align: center; white-space: pre }
      #msg { min-height: 20px; margin: 8px 0; color: #b3261e }
      footer { display: flex; justify-content: flex-end; gap: 10px }
      button { padding: 8px 18px; font: inherit; font-weight: 600; border-radius: 6px; border: 1px solid #8a8a8a; background: #fff; color: #222; cursor: pointer }
      #go { background: #1f4e79; border-color: #1f4e79; color: #fff }
      #go:disabled { opacity: .45; cursor: default }
      input:focus-visible, textarea:focus-visible, button:focus-visible { outline: 3px solid #7fb2e5; outline-offset: 1px }
    </style>
    <dialog aria-labelledby="h"><form method="dialog">
      <h2 id="h">Print file label</h2>
      <label>File name<textarea id="name" rows="2" maxlength="120" autocomplete="off" spellcheck="false" aria-describedby="hint"></textarea>
        <small id="hint">Long names go to two lines. Press Enter to choose where the second line starts.</small></label>
      <label>City or county<input id="city" maxlength="120" autocomplete="off" spellcheck="false"></label>
      <div id="preview" aria-hidden="true"><div id="p1"></div><div id="p2"></div></div>
      <div id="msg" role="alert"></div>
      <footer><button type="button" id="cancel">Cancel</button><button type="submit" id="go">Print</button></footer>
    </form></dialog>`;
  const $ = id => root.getElementById(id);
  const dialog = root.querySelector('dialog');
  const tidy = v => v.replace(/\s+/g, ' ').trim();
  // Keeps the first line break; the label has room for two lines of file name.
  const tidyName = v => {
    const [first = '', ...rest] = v.split('\n').map(tidy).filter(Boolean);
    return rest.length ? `${first}\n${rest.join(' ')}` : first;
  };

  // Mirrors the printed layout at 1.7 px per point.
  const refresh = () => {
    const name = tidyName($('name').value), city = tidy($('city').value);
    const label = layout(name, city);
    const draw = (id, text, pt) => {
      $(id).textContent = text;
      $(id).style.fontSize = `${(pt || 7) * 1.7}px`;
      $(id).style.lineHeight = `${label.leading * 1.7}px`;
    };
    draw('p1', label.lines.join('\n').toUpperCase(), label.namePt);
    draw('p2', city, label.cityPt);
    const fits = label.namePt && label.cityPt;
    $('go').disabled = !name || !city || !fits;
    $('msg').textContent = fits ? '' : 'Too long for the label. Shorten it to print.';
  };
  const open = (name, city, message) => {
    $('name').value = name;
    $('city').value = city;
    dialog.showModal();
    refresh();
    if (message) $('msg').textContent = message;
    (name ? city ? $('go') : $('city') : $('name')).focus();
  };

  for (const id of ['name', 'city']) $(id).addEventListener('input', refresh);
  // One break is all that fits, so a second Enter does nothing.
  $('name').addEventListener('keydown', ev => {
    const box = ev.target, kept = box.value.slice(0, box.selectionStart) + box.value.slice(box.selectionEnd);
    if (ev.key === 'Enter' && kept.includes('\n')) ev.preventDefault();
  });
  $('cancel').addEventListener('click', () => dialog.close());
  // Keep typing in the pop-up away from Humperdink's own keyboard and click handlers.
  for (const t of ['keydown', 'keypress', 'keyup', 'click', 'mousedown']) host.addEventListener(t, ev => ev.stopPropagation());

  let busy = false;
  root.querySelector('form').addEventListener('submit', async ev => {
    ev.preventDefault();
    if (busy || $('go').disabled) return;
    busy = true;
    const name = tidyName($('name').value), city = tidy($('city').value);
    dialog.close();
    clearTimeout(timer);
    show('fa-spinner fa-spin', '', 'Printing…');
    try {
      const text = await send(layout(name, city));
      text ? done(text, true) : idle();
    } catch (e) {
      idle();
      open(name, city, e.message); // keep their edits
    } finally { busy = false; }
  });

  btn.addEventListener('click', ev => {
    ev.stopPropagation();
    if (busy || dialog.open) return;
    let city = '', message = '';
    try { city = locationLine(gridRows()); } catch (e) { message = `${e.message}. Enter the city or county.`; }
    open(fileName(document.title), city, message);
  });
  idle();
  document.body.append(note, host);
  // The toolbar can render late, so wait for it.
  let tries = 0;
  const place = () => {
    const after = document.getElementById('btn_LoanDetailsDuplicate');
    if (after) return after.after(btn);
    if (++tries < 60) return setTimeout(place, 500);
    btn.style.cssText = 'position:fixed;right:20px;bottom:70px;z-index:99999';
    document.body.append(btn);
  };
  place();
})();
