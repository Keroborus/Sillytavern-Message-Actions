// Message Actions — choose, for each message button, whether it's shown on the message, in the
// ☰ menu or hidden, and the order they appear in. Split out of Yggdrasil in its 3.8 release.
// Buttons are never moved or rebuilt: hidden ones stay in place, the order is CSS `order`, and the
// menu clicks the real (hidden) button, so SillyTavern's and other extensions' handlers keep working.
//
// 1.2.0: a Mode Switcher-style card in the Extensions drawer and a full editor window (live preview,
// search, Shown / Menu / Hidden switches, drag or arrows to set the order).

const MODULE = 'messageActions';

// SillyTavern's built-in buttons, in template order, with readable names and default places.
const KNOWN_ACTIONS = [
    ['mes_edit', 'Edit', 'fa-pencil', 'inline'],
    ['mes_copy', 'Copy', 'fa-copy', 'inline'],
    ['mes_bookmark', 'Open checkpoint', 'fa-flag', 'inline'],
    ['mes_stmb_start', 'Memory Books: scene start', 'fa-caret-right', 'inline'],
    ['mes_stmb_end', 'Memory Books: scene end', 'fa-caret-left', 'inline'],
    ['mes_translate', 'Translate', 'fa-language', 'menu'],
    ['sd_message_gen', 'Generate image', 'fa-paintbrush', 'menu'],
    ['mes_narrate', 'Narrate', 'fa-bullhorn', 'menu'],
    ['mes_prompt', 'Prompt', 'fa-square-poll-horizontal', 'menu'],
    ['mes_hide', 'Exclude from prompts', 'fa-eye', 'menu'],
    ['mes_unhide', 'Include in prompts', 'fa-eye-slash', 'menu'],
    ['mes_media_gallery', 'Media: gallery view', 'fa-photo-film', 'menu'],
    ['mes_media_list', 'Media: list view', 'fa-table-cells-large', 'menu'],
    ['mes_embed', 'Embed file or image', 'fa-paperclip', 'menu'],
    ['mes_swipe_picker', 'Swipe history', 'fa-bookmark', 'menu'],
    ['mes_create_bookmark', 'Create checkpoint', 'fa-flag-checkered', 'menu'],
    ['mes_create_branch', 'Create branch', 'fa-code-branch', 'menu'],
];
const BUILTIN = new Set(KNOWN_ACTIONS.map(([k]) => k));
// Where a button comes from, shown under its name in the editor.
const SOURCES = [
    [/^mes_stmb_/, 'Memory Books'], [/^lrt-/, 'Yggdrasil'], [/^mes_tracker/, 'Tracker'],
    [/^rpg-/, 'RPG Companion'], [/^mes_weatherpack/, 'WeatherPack'], [/^mes_askai/, 'Ask AI'],
];
const sourceOf = key => (SOURCES.find(([re]) => re.test(key)) || [])[1] || (BUILTIN.has(key) ? 'SillyTavern' : 'Added by an extension');
// Buttons where SillyTavern shows only one of the two at a time.
const PAIRS = {
    mes_hide: 'mes_unhide', mes_unhide: 'mes_hide',
    mes_media_gallery: 'mes_media_list', mes_media_list: 'mes_media_gallery',
    mes_bookmark: 'mes_create_bookmark', mes_create_bookmark: 'mes_bookmark',
};
// Why SillyTavern isn't showing a button on this message.
const REASONS = {
    mes_translate: 'Switch on Chat Translation (Extensions) to use this.',
    sd_message_gen: 'Set up Image Generation (Extensions) to use this.',
    mes_narrate: 'Switch on TTS (Extensions) to use this.',
    mes_prompt: 'No saved prompt for this message (only AI replies from this session have one).',
    mes_hide: 'This message is already excluded.',
    mes_unhide: 'This message isn\'t excluded.',
    mes_media_gallery: 'This message has no images.',
    mes_media_list: 'This message has no images.',
    mes_bookmark: 'This message has no checkpoint yet.',
    mes_create_bookmark: 'This message already has a checkpoint.',
    mes_swipe_picker: 'This message has no other swipes.',
};
const unavailableReason = key => REASONS[key] || 'SillyTavern or its extension isn\'t showing this on this message.';
const PLACES = [['inline', 'Shown', 'fa-eye'], ['menu', 'Menu', 'fa-bars'], ['hidden', 'Hidden', 'fa-eye-slash']];
const GROUPS = { inline: 'Shown on the message', menu: 'In the ☰ menu', hidden: 'Hidden' };
const GENERIC_CLASSES = new Set(['mes_button', 'interactable', 'displayNone', 'hoverglow', 'menu_button',
    'on', 'in-scene', 'valid-start-point', 'valid-end-point', 'extraMesButtonsHint', 'extraMesButtons']);

const ctx = () => SillyTavern.getContext();
const save = () => ctx().saveSettingsDebounced();
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// --------------------------------------------------------------- settings ---
function settings() {
    const all = ctx().extensionSettings;
    if (!all[MODULE]) {
        // first run: take over what Yggdrasil (3.7 and earlier) had saved
        const old = all.yggdrasil?.actions || all.asgardRail?.actions;
        all[MODULE] = old
            ? { enabled: old.enabled !== false, place: structuredClone(old.place || {}), known: structuredClone(old.known || {}), imported: true }
            : { enabled: true, place: {}, known: {} };
        if (old) setTimeout(() => toastr.info('Your message-action choices were brought over from Yggdrasil.', 'Message Actions'), 1500);
        save();
    }
    const a = all[MODULE];
    a.place ??= {}; a.known ??= {};
    a.showUnavailable ??= true;
    a.menuBtn ??= 'start';   // 1.2.0: the ☰ before or after the shown buttons
    for (const [key, label, icon, place] of KNOWN_ACTIONS) {
        a.known[key] ??= { label, icon };
        a.place[key] ??= place;
    }
    // 1.2.0: one order for every button; each group (shown, menu) follows it
    if (!Array.isArray(a.order)) a.order = [];
    const seen = new Set(a.order.filter(k => a.known[k]));
    a.order = [...seen];
    for (const k of [...KNOWN_ACTIONS.map(([k]) => k), ...Object.keys(a.known)]) if (!seen.has(k)) { seen.add(k); a.order.push(k); }
    return a;
}

const actionKey = node => [...node.classList].find(c => !GENERIC_CLASSES.has(c) && !/^fa($|-)/.test(c)) || null;
const actionIcon = node => [...node.classList].find(c => /^fa-/.test(c) && !/^fa-(solid|regular|brands|light|thin|duotone)$/.test(c)) || 'fa-circle';
const order = a => a.order.filter(k => a.known[k]);

// Look at the messages on screen and remember any button not seen yet.
function discover() {
    const a = settings();
    let added = 0;
    for (const node of document.querySelectorAll('#chat .mes .mes_buttons > div, #chat .mes .extraMesButtons > div')) {
        if (node.matches('.extraMesButtons, .extraMesButtonsHint')) continue;
        const key = actionKey(node);
        if (!key || a.known[key]) continue;
        const label = node.getAttribute('title') || node.dataset.tooltip || key.replace(/^mes_/, '').replace(/[_-]+/g, ' ');
        a.known[key] = { label: label.split('\n')[0].slice(0, 60), icon: actionIcon(node) };
        a.place[key] ??= 'menu';
        a.order.push(key);
        added++;
    }
    if (added) { save(); applyStyle(); renderPanel(); }
    return added;
}

// ------------------------------------------------- the hiding and the order ---
function applyStyle() {
    const a = settings(), root = document.documentElement;
    root.classList.toggle('mact-on', !!a.enabled);
    let tag = document.getElementById('mact-style');
    if (!a.enabled) { tag?.remove(); closeMenu(); announce(); return; }
    if (!tag) { tag = document.createElement('style'); tag.id = 'mact-style'; document.head.appendChild(tag); }
    const sel = k => '.' + CSS.escape(k);
    const tucked = Object.keys(a.place).filter(k => a.place[k] !== 'inline');
    const hasMenu = Object.values(a.place).includes('menu');
    const R = 'html.mact-on #chat .mes .mes_buttons';
    let css = '';
    if (tucked.length) css += `html.mact-on:not(.mact-probe) #chat .mes :is(${tucked.map(sel).join(', ')}) { display: none !important; }\n`;
    css += hasMenu
        ? `html.mact-on #chat .mes .extraMesButtonsHint { display: inline-flex !important; justify-content: center; align-items: center; }\n`
        : `html.mact-on #chat .mes .extraMesButtonsHint { display: none !important; }\n`;
    // the order on the message: the drawer is display: contents (style.css), so every button is one
    // flex item of the row and CSS order works across both; buttons we don't know go after ours
    css += `${R} > *, ${R} > .extraMesButtons > * { order: 900; }\n`;
    order(a).filter(k => a.place[k] === 'inline').forEach((k, i) => { css += `${R} ${sel(k)} { order: ${i + 1}; }\n`; });
    css += `${R} > .extraMesButtonsHint { order: ${a.menuBtn === 'end' ? 999 : 0}; }\n`;
    tag.textContent = css;
    announce();
}
// 1.1.1: themes that draw their own message buttons (Yggdrasil's Portrait card) repaint on this
const announce = () => {
    const a = settings();
    document.dispatchEvent(new CustomEvent('mact:changed', { detail: { place: { ...a.place }, order: order(a), menuBtn: a.menuBtn, enabled: !!a.enabled } }));
};

// --------------------------------------------------------------- the menu ---
function menuKey(e) { if (e.key === 'Escape') { e.stopPropagation(); closeMenu(); } }
function closeMenu() {
    document.getElementById('mact-menu')?.remove();
    document.getElementById('mact-shade')?.remove();
    document.removeEventListener('keydown', menuKey, true);
}

function openMenu(mes, anchor) {
    closeMenu();
    const a = settings(), root = document.documentElement;
    root.classList.add('mact-probe'); // briefly lift our own hiding to see what SillyTavern itself shows
    const found = [];
    for (const key of order(a)) {
        if (a.place[key] !== 'menu') continue;
        const btn = mes.querySelector('.mes_block .' + CSS.escape(key));
        if (!btn) continue; // the extension that adds it isn't loaded
        const label = (btn.getAttribute('title') || btn.dataset.tooltip || '').split('\n')[0] || a.known[key]?.label || key;
        const off = getComputedStyle(btn).display === 'none';
        found.push({ key, btn, label, icon: actionIcon(btn), on: btn.matches('.on, .in-scene'), off, why: off ? unavailableReason(key) : '' });
    }
    root.classList.remove('mact-probe');
    const live = new Set(found.filter(i => !i.off).map(i => i.key));
    const seenPair = new Set();
    const items = found.filter(i => {
        if (!i.off) return true;
        if (a.showUnavailable === false) return false;
        const mate = PAIRS[i.key];
        if (!mate) return true;
        if (live.has(mate)) return false;     // e.g. "Include" when "Exclude" is the one that applies
        if (seenPair.has(mate)) return false; // both halves unavailable: list just one
        seenPair.add(i.key);
        return true;
    });
    // usable actions first (in your order), then the unavailable ones
    items.sort((x, y) => x.off - y.off);
    if (!items.length) { toastr.info('No menu actions for this message.'); return; }

    const phone = window.matchMedia('(max-width: 1000px)').matches;
    const m = document.createElement('div');
    m.id = 'mact-menu';
    m.className = phone ? 'is-sheet' : 'is-pop';
    m.setAttribute('role', 'menu');
    m.innerHTML = '<div class="mact-title">Message actions</div><div class="mact-grid"></div>';
    const grid = m.querySelector('.mact-grid');
    let divided = false;
    for (const it of items) {
        if (it.off && !divided && items.some(i => !i.off)) {
            grid.insertAdjacentHTML('beforeend', '<div class="mact-sub">Not available on this message</div>');
            divided = true;
        }
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'mact-item' + (it.on ? ' is-on' : '') + (it.off ? ' is-off' : '');
        b.setAttribute('role', 'menuitem');
        if (it.off) { b.setAttribute('aria-disabled', 'true'); b.title = it.why; }
        b.innerHTML = `<i class="fa-solid ${esc(it.icon)}"></i><span class="mact-text"><span>${esc(it.label)}</span>${it.off ? `<small>${esc(it.why)}</small>` : ''}</span>`;
        b.addEventListener('click', e => {
            e.stopPropagation();
            if (it.off) { toastr.info(it.why, it.label); return; }
            closeMenu(); it.btn.click();
        });
        grid.appendChild(b);
    }
    m.addEventListener('click', e => e.stopPropagation());
    const shade = document.createElement('div');
    shade.id = 'mact-shade';
    if (phone) shade.className = 'is-dim';
    shade.addEventListener('click', e => { e.stopPropagation(); closeMenu(); });
    document.body.append(shade, m);

    if (!phone) { // pop-over beside the button, kept on screen
        const r = anchor.getBoundingClientRect(), w = m.offsetWidth, h = m.offsetHeight;
        let left = r.right - w, top = r.bottom + 6;
        if (top + h > innerHeight - 8) top = Math.max(8, r.top - h - 6);
        left = Math.max(8, Math.min(left, innerWidth - w - 8));
        m.style.left = left + 'px'; m.style.top = top + 'px';
    }
    document.addEventListener('keydown', menuKey, true);
    m.querySelector('.mact-item')?.focus({ preventScroll: true });
}

// Take over SillyTavern's "…" button while switched on (capture phase, so
// SillyTavern's own toggle never sees the click).
function onHintClick(e) {
    const hint = e.target.closest?.('#chat .mes .extraMesButtonsHint');
    if (!hint || !settings().enabled) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (document.getElementById('mact-menu')) return closeMenu();
    openMenu(hint.closest('.mes'), hint);
}

// ------------------------------------------------------- shared drawings ---
const icon = (a, k) => a.known[k]?.icon || 'fa-circle';
const label = (a, k) => a.known[k]?.label || k;
const counts = s => {
    const c = { inline: 0, menu: 0, hidden: 0 };
    for (const k of s.order) if (c[s.place[k]] !== undefined) c[s.place[k]]++;
    return c;
};
const countLine = c => `${c.inline} shown · ${c.menu} in the menu · ${c.hidden} hidden`;

/** The message's button row as it will look: the shown buttons in order, and the ☰. */
function stripHtml(a, s) {
    const shown = s.order.filter(k => s.place[k] === 'inline');
    const hasMenu = s.order.some(k => s.place[k] === 'menu');
    const btns = shown.map(k => `<i class="fa-solid ${esc(icon(a, k))}" title="${esc(label(a, k))}"></i>`);
    const menu = hasMenu ? '<i class="fa-solid fa-bars mact-strip-menu" title="☰ menu"></i>' : '';
    const all = s.menuBtn === 'end' ? [...btns, menu] : [menu, ...btns];
    return all.join('') || '<span class="mact-strip-empty">No buttons on the message</span>';
}

// -------------------------------------------------------------- the panel ---
function panelHtml() {
    return `
    <div id="mact-panel" class="inline-drawer">
      <div class="inline-drawer-toggle inline-drawer-header">
        <b><i class="fa-solid fa-bars"></i> Message Actions</b>
        <div class="inline-drawer-icon fa-solid fa-circle-chevron-down down"></div>
      </div>
      <div class="inline-drawer-content">
        <label class="checkbox_label mact-check" for="mact-on">
          <input type="checkbox" id="mact-on"><span>Organise message actions</span>
        </label>
        <div class="mact-card" id="mact-card">
          <div class="mact-card-head">
            <i class="fa-solid fa-message mact-card-icon"></i>
            <span class="mact-card-name">Message buttons</span>
            <span class="mact-badge" id="mact-badge"></span>
          </div>
          <div class="mact-strip" id="mact-strip" aria-label="How the buttons sit on a message"></div>
          <div class="mact-card-line" id="mact-count"></div>
          <div class="mact-card-actions">
            <div class="menu_button mact-edit" id="mact-edit"><i class="fa-solid fa-pen-to-square"></i><span>Edit buttons and order</span></div>
            <div class="menu_button mact-icon-btn" id="mact-scan" title="Rescan the chat for buttons other extensions added"><i class="fa-solid fa-magnifying-glass"></i></div>
          </div>
        </div>
        <div class="mact-hint">Works with any theme. New buttons from other extensions start in the ☰ menu.</div>
      </div>
    </div>`;
}

function renderPanel() {
    if (!document.getElementById('mact-panel')) return;
    const a = settings(), s = { order: order(a), place: a.place, menuBtn: a.menuBtn };
    $('#mact-on').prop('checked', !!a.enabled);
    $('#mact-card').toggleClass('is-off', !a.enabled);
    $('#mact-badge').text(a.enabled ? 'On' : 'Off').toggleClass('is-off', !a.enabled);
    $('#mact-strip').html(stripHtml(a, s));
    $('#mact-count').text(countLine(counts(s)));
}

function bindPanel() {
    $('#mact-on').on('change', function () { settings().enabled = this.checked; save(); applyStyle(); renderPanel(); });
    $('#mact-edit').on('click', () => openEditor());
    $('#mact-scan').on('click', () => {
        const found = discover();
        toastr.info(found ? `Found ${found} new button${found > 1 ? 's' : ''}; ${found > 1 ? 'they start' : 'it starts'} in the menu.` : 'No new buttons found in this chat.');
    });
}

// ------------------------------------------------------------- the editor ---
// Works on a copy (draft); Save writes it back, Cancel drops it.
async function openEditor() {
    discover();
    const a = settings();
    const d = { order: order(a), place: { ...a.place }, menuBtn: a.menuBtn, showUnavailable: a.showUnavailable !== false };
    const ui = { filter: 'all', q: '' };
    const root = document.createElement('div');
    root.className = 'mact-editor';
    root.innerHTML = `
      <div class="mact-ed-title">Message actions</div>
      <div class="mact-ed-sub">Choose where each button goes, and drag them (or use the arrows) to set their order.</div>
      <div class="mact-preview">
        <div class="mact-pv-msg">
          <div class="mact-pv-head"><span class="mact-pv-name">Character</span><span class="mact-strip mact-pv-strip" data-r="strip"></span></div>
          <div class="mact-pv-text"></div><div class="mact-pv-text is-short"></div>
        </div>
        <div class="mact-pv-menu">
          <div class="mact-pv-menu-title">☰ menu</div>
          <div data-r="menu"></div>
        </div>
      </div>
      <div class="mact-ed-head">
        <label>Buttons</label>
        <span class="mact-seg mact-seg-filter" data-r="filter">
          <span data-f="all">All</span><span data-f="inline">Shown</span><span data-f="menu">Menu</span><span data-f="hidden">Hidden</span>
        </span>
        <input type="search" class="text_pole mact-search" placeholder="Search buttons…" data-r="search">
      </div>
      <div class="mact-list" data-r="list"></div>
      <div class="mact-tools">
        <span class="mact-link" data-t="scan"><i class="fa-solid fa-magnifying-glass"></i> Rescan chat</span>
        <span class="mact-link" data-t="az"><i class="fa-solid fa-arrow-down-a-z"></i> Sort A–Z</span>
        <span class="mact-link" data-t="reset"><i class="fa-solid fa-rotate-left"></i> Reset to defaults</span>
      </div>
      <div class="mact-grid2">
        <div class="mact-field">
          <label>☰ button on the message</label>
          <span class="mact-seg" data-r="menubtn"><span data-m="start">Before the buttons</span><span data-m="end">After the buttons</span></span>
        </div>
        <label class="checkbox_label mact-field-check"><input type="checkbox" data-r="unavail"><span>List menu actions that can't be used on a message (dimmed, with the reason)</span></label>
      </div>`;
    const $r = n => root.querySelector(`[data-r="${n}"]`);

    function drawPreview() {
        $r('strip').innerHTML = stripHtml(a, d);
        const menu = d.order.filter(k => d.place[k] === 'menu');
        $r('menu').innerHTML = menu.length
            ? menu.map(k => `<div class="mact-pv-item"><i class="fa-solid ${esc(icon(a, k))}"></i><span>${esc(label(a, k))}</span></div>`).join('')
            : '<div class="mact-pv-none">Empty: the ☰ is hidden</div>';
    }
    function rowHtml(k) {
        const p = d.place[k];
        return `<div class="mact-row" data-k="${esc(k)}" draggable="true">
            <span class="mact-grip fa-solid fa-grip-vertical" title="Drag to reorder"></span>
            <i class="fa-solid ${esc(icon(a, k))} mact-row-icon"></i>
            <div class="mact-row-text"><div class="mact-row-name">${esc(label(a, k))}</div><div class="mact-row-sub">${esc(sourceOf(k))}</div></div>
            <span class="mact-move">
              <button type="button" class="mact-arrow" data-mv="-1" title="Move up"><i class="fa-solid fa-chevron-up"></i></button>
              <button type="button" class="mact-arrow" data-mv="1" title="Move down"><i class="fa-solid fa-chevron-down"></i></button>
            </span>
            <span class="mact-seg mact-seg-place">${PLACES.map(([v, l, ic]) => `<span data-p="${v}" class="${p === v ? 'is-' + v : ''}" title="${GROUPS[v]}"><i class="fa-solid ${ic}"></i><b>${l}</b></span>`).join('')}</span>
          </div>`;
    }
    function drawList() {
        const q = ui.q.trim().toLowerCase();
        const match = k => !q || label(a, k).toLowerCase().includes(q) || sourceOf(k).toLowerCase().includes(q);
        let html = '';
        for (const g of ['inline', 'menu', 'hidden']) {
            if (ui.filter !== 'all' && ui.filter !== g) continue;
            const keys = d.order.filter(k => d.place[k] === g);
            const shown = keys.filter(match);
            html += `<div class="mact-group" data-g="${g}"><span>${GROUPS[g]}</span><small>${keys.length}</small></div>`;
            html += shown.length ? shown.map(rowHtml).join('')
                : `<div class="mact-empty" data-g="${g}">${q ? 'No matches' : g === 'inline' ? 'Nothing on the message yet. Drag a button here.' : 'Drag a button here.'}</div>`;
        }
        $r('list').innerHTML = html;
        for (const el of root.querySelectorAll('[data-r="filter"] > span')) el.classList.toggle('is-sel', el.dataset.f === ui.filter);
        for (const el of root.querySelectorAll('[data-r="menubtn"] > span')) el.classList.toggle('is-sel', el.dataset.m === d.menuBtn);
        drawPreview();
    }

    /** Moves key k to just before `before` (or to the end of group g), taking g's place. */
    function moveTo(k, g, before) {
        d.order = d.order.filter(x => x !== k);
        d.place[k] = g;
        let i = before ? d.order.indexOf(before) : -1;
        if (i < 0) {   // after the last button of that group (or at the very end)
            const last = d.order.reduce((acc, x, j) => d.place[x] === g ? j : acc, -1);
            i = last + 1 || d.order.length;
        }
        d.order.splice(i, 0, k);
    }
    function nudge(k, dir) {
        const group = d.order.filter(x => d.place[x] === d.place[k]);
        const j = group.indexOf(k) + dir;
        if (j < 0 || j >= group.length) return;
        const other = group[j], ia = d.order.indexOf(k), ib = d.order.indexOf(other);
        [d.order[ia], d.order[ib]] = [d.order[ib], d.order[ia]];
    }
    const focusRow = k => root.querySelector(`.mact-row[data-k="${CSS.escape(k)}"]`)?.scrollIntoView({ block: 'nearest' });

    root.addEventListener('click', e => {
        const t = e.target;
        const row = t.closest('.mact-row'), k = row?.dataset.k;
        const pl = t.closest('[data-p]'), mv = t.closest('[data-mv]');
        if (pl && k) { if (d.place[k] !== pl.dataset.p) { moveTo(k, pl.dataset.p); drawList(); focusRow(k); } return; }
        if (mv && k) { nudge(k, Number(mv.dataset.mv)); drawList(); focusRow(k); return; }
        const f = t.closest('[data-f]'); if (f) { ui.filter = f.dataset.f; drawList(); return; }
        const m = t.closest('[data-m]'); if (m) { d.menuBtn = m.dataset.m; drawList(); return; }
        const tool = t.closest('[data-t]')?.dataset.t;
        if (tool === 'scan') {
            const n = discover();
            for (const key of order(a)) if (!d.order.includes(key)) { d.order.push(key); d.place[key] = a.place[key]; }
            toastr.info(n ? `Found ${n} new button${n > 1 ? 's' : ''}.` : 'No new buttons found in this chat.');
            drawList();
        } else if (tool === 'az') {
            const by = k => label(a, k).toLowerCase();
            const sorted = [...d.order].sort((x, y) => by(x).localeCompare(by(y)));
            // only the groups on screen are sorted; the others keep their order
            const groups = ui.filter === 'all' ? ['inline', 'menu', 'hidden'] : [ui.filter];
            const queue = Object.fromEntries(groups.map(g => [g, sorted.filter(x => d.place[x] === g)]));
            d.order = d.order.map(x => groups.includes(d.place[x]) ? queue[d.place[x]].shift() : x);
            drawList();
        } else if (tool === 'reset') {
            const def = Object.fromEntries(KNOWN_ACTIONS.map(([key, , , p]) => [key, p]));
            for (const key of d.order) d.place[key] = def[key] || 'menu';
            d.order = [...KNOWN_ACTIONS.map(([key]) => key), ...d.order.filter(x => !BUILTIN.has(x))];
            d.menuBtn = 'start';
            drawList();
        }
    });
    root.addEventListener('keydown', e => {   // arrows on a focused row's buttons: Alt+↑/↓ moves the row
        const k = e.target.closest?.('.mact-row')?.dataset.k;
        if (!k || !e.altKey || !['ArrowUp', 'ArrowDown'].includes(e.key)) return;
        e.preventDefault(); nudge(k, e.key === 'ArrowUp' ? -1 : 1); drawList();
        root.querySelector(`.mact-row[data-k="${CSS.escape(k)}"] .mact-arrow`)?.focus();
    });
    $r('search').addEventListener('input', e => { ui.q = e.target.value; drawList(); });
    $r('unavail').checked = d.showUnavailable;
    $r('unavail').addEventListener('change', e => { d.showUnavailable = e.target.checked; });

    // dragging (mouse); on touch screens the arrows do the same
    let dragKey = null;
    root.addEventListener('dragstart', e => {
        const row = e.target.closest?.('.mact-row');
        if (!row) return;
        dragKey = row.dataset.k;
        row.classList.add('is-dragging');
        e.dataTransfer.effectAllowed = 'move';
        try { e.dataTransfer.setData('text/plain', dragKey); } catch { /* some browsers */ }
    });
    const clearMarks = () => root.querySelectorAll('.drop-before, .drop-after, .drop-into').forEach(el => el.classList.remove('drop-before', 'drop-after', 'drop-into'));
    root.addEventListener('dragover', e => {
        if (!dragKey) return;
        const row = e.target.closest?.('.mact-row'), grp = e.target.closest?.('.mact-group, .mact-empty');
        if (!row && !grp) return;
        e.preventDefault();
        clearMarks();
        if (row) {
            const r = row.getBoundingClientRect();
            row.classList.add(e.clientY < r.top + r.height / 2 ? 'drop-before' : 'drop-after');
        } else grp.classList.add('drop-into');
    });
    root.addEventListener('dragleave', e => { if (!root.contains(e.relatedTarget)) clearMarks(); });
    root.addEventListener('drop', e => {
        if (!dragKey) return;
        e.preventDefault();
        const row = e.target.closest?.('.mact-row'), grp = e.target.closest?.('.mact-group, .mact-empty');
        const k = dragKey;
        if (row && row.dataset.k !== k) {
            const target = row.dataset.k, g = d.place[target];
            const r = row.getBoundingClientRect();
            if (e.clientY < r.top + r.height / 2) moveTo(k, g, target);
            else {   // after the target: before the next one of that group
                const group = d.order.filter(x => d.place[x] === g && x !== k);
                moveTo(k, g, group[group.indexOf(target) + 1]);
            }
        } else if (grp) {
            const g = grp.dataset.g, first = d.order.find(x => d.place[x] === g && x !== k);
            moveTo(k, g, grp.classList.contains('mact-group') ? first : undefined);
        }
        dragKey = null; clearMarks(); drawList(); focusRow(k);
    });
    root.addEventListener('dragend', () => { dragKey = null; clearMarks(); root.querySelector('.is-dragging')?.classList.remove('is-dragging'); });

    drawList();
    const c = ctx();
    const result = await c.callGenericPopup(root, c.POPUP_TYPE.CONFIRM, '', {
        wider: true, allowVerticalScrolling: true, okButton: 'Save', cancelButton: 'Cancel',
    });
    if (result !== c.POPUP_RESULT.AFFIRMATIVE) return false;
    const s = settings();
    s.order = d.order; s.place = d.place; s.menuBtn = d.menuBtn; s.showUnavailable = d.showUnavailable;
    save(); applyStyle(); renderPanel();
    toastr.success('Message buttons saved.', 'Message Actions', { timeOut: 2000 });
    return true;
}

// ---------------------------------------------------------------- start-up ---
let started = false;
function init() {
    if (started || !document.getElementById('extensions_settings2')) return;
    started = true;
    settings();
    $('#extensions_settings2').append(panelHtml());
    bindPanel();
    applyStyle();
    renderPanel();
    document.addEventListener('click', onHintClick, true);
    discover();
}

// for other extensions and testing: open the editor (e.g. from a Quick Reply)
globalThis.messageActionsEditor = () => openEditor();

jQuery(() => {
    const { eventSource, event_types } = ctx();
    init();
    eventSource.on(event_types.APP_READY, init);
    // pick up buttons other extensions add as messages render
    let t;
    const rescan = () => { clearTimeout(t); t = setTimeout(() => started && discover(), 600); };
    for (const ev of ['CHAT_CHANGED', 'CHARACTER_MESSAGE_RENDERED', 'USER_MESSAGE_RENDERED', 'MORE_MESSAGES_LOADED']) {
        if (event_types[ev]) eventSource.on(event_types[ev], rescan);
    }
});
