// Message Actions — choose per message button: shown, in the ☰ menu, or hidden.
// Split out of Yggdrasil in its 3.8 release. Buttons are never moved or rebuilt:
// hidden ones stay in place, and the menu clicks the real (hidden) button, so
// SillyTavern's and other extensions' handlers keep working.

const MODULE = 'messageActions';

// SillyTavern's built-in buttons, in template order, with readable names.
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
const PLACES = [['inline', 'Shown'], ['menu', 'In menu'], ['hidden', 'Hidden']];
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
    for (const [key, label, icon, place] of KNOWN_ACTIONS) {
        a.known[key] ??= { label, icon };
        a.place[key] ??= place;
    }
    return a;
}

const actionKey = node => [...node.classList].find(c => !GENERIC_CLASSES.has(c) && !/^fa($|-)/.test(c)) || null;
const actionIcon = node => [...node.classList].find(c => /^fa-/.test(c) && !/^fa-(solid|regular|brands|light|thin|duotone)$/.test(c)) || 'fa-circle';
const order = a => [...KNOWN_ACTIONS.map(([k]) => k), ...Object.keys(a.known).filter(k => !KNOWN_ACTIONS.some(([kk]) => kk === k))];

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
        added++;
    }
    if (added) { save(); applyStyle(); renderRows(); }
    return added;
}

// ------------------------------------------------------------- the hiding ---
function applyStyle() {
    const a = settings(), root = document.documentElement;
    root.classList.toggle('mact-on', !!a.enabled);
    let tag = document.getElementById('mact-style');
    if (!a.enabled) { tag?.remove(); closeMenu(); return; }
    if (!tag) { tag = document.createElement('style'); tag.id = 'mact-style'; document.head.appendChild(tag); }
    const sel = k => '.' + CSS.escape(k);
    const tucked = Object.keys(a.place).filter(k => a.place[k] !== 'inline');
    const hasMenu = Object.values(a.place).includes('menu');
    let css = '';
    if (tucked.length) css += `html.mact-on:not(.mact-probe) #chat .mes :is(${tucked.map(sel).join(', ')}) { display: none !important; }\n`;
    css += hasMenu
        ? 'html.mact-on #chat .mes .extraMesButtonsHint { display: inline-flex !important; justify-content: center; align-items: center; }\n'
        : 'html.mact-on #chat .mes .extraMesButtonsHint { display: none !important; }\n';
    tag.textContent = css;
}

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
    // usable actions first, then the unavailable ones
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

// -------------------------------------------------------------- the panel ---
function panelHtml() {
    return `
    <div id="mact-panel" class="inline-drawer">
      <div class="inline-drawer-toggle inline-drawer-header">
        <b><i class="fa-solid fa-ellipsis"></i> Message Actions</b>
        <div class="inline-drawer-icon fa-solid fa-circle-chevron-down down"></div>
      </div>
      <div class="inline-drawer-content">
        <label class="checkbox_label mact-check" for="mact-on">
          <input type="checkbox" id="mact-on"><span>Organise message actions</span>
        </label>
        <p class="mact-note">Choose what sits on each message, what goes in the ☰ menu and what is hidden. Works with any theme.</p>
        <label class="checkbox_label mact-check" for="mact-unavail">
          <input type="checkbox" id="mact-unavail"><span>List menu actions that can't be used on a message (dimmed, with the reason)</span>
        </label>
        <div id="mact-rows"></div>
        <div class="mact-buttons">
          <div class="menu_button" id="mact-scan" title="Pick up buttons added by other extensions"><i class="fa-solid fa-magnifying-glass"></i> Rescan chat</div>
          <div class="menu_button" id="mact-reset"><i class="fa-solid fa-rotate-left"></i> Reset</div>
        </div>
      </div>
    </div>`;
}

function renderRows() {
    const box = document.getElementById('mact-rows');
    if (!box) return;
    const a = settings();
    box.innerHTML = order(a).map(k => `
        <label class="mact-row"><i class="fa-solid ${esc(a.known[k]?.icon || 'fa-circle')}"></i><span>${esc(a.known[k]?.label || k)}</span>
          <select class="text_pole" data-mact="${esc(k)}">${PLACES.map(([v, l]) => `<option value="${v}"${a.place[k] === v ? ' selected' : ''}>${l}</option>`).join('')}</select></label>`).join('');
    box.classList.toggle('is-off', !a.enabled);
    $('#mact-on').prop('checked', !!a.enabled);
    $('#mact-unavail').prop('checked', a.showUnavailable !== false);
}

function bindPanel() {
    $('#mact-on').on('change', function () { settings().enabled = this.checked; save(); applyStyle(); renderRows(); });
    $('#mact-unavail').on('change', function () { settings().showUnavailable = this.checked; save(); });
    $('#mact-rows').on('change', '[data-mact]', function () { settings().place[this.dataset.mact] = this.value; save(); applyStyle(); });
    $('#mact-scan').on('click', () => {
        const found = discover();
        toastr.info(found ? `Found ${found} new button${found > 1 ? 's' : ''}; ${found > 1 ? 'they start' : 'it starts'} in the menu.` : 'No new buttons found in this chat.');
    });
    $('#mact-reset').on('click', () => {
        const a = settings();
        for (const k of Object.keys(a.place)) a.place[k] = 'menu';
        for (const [k, , , place] of KNOWN_ACTIONS) a.place[k] = place;
        save(); applyStyle(); renderRows();
    });
}

// ---------------------------------------------------------------- start-up ---
let started = false;
function init() {
    if (started || !document.getElementById('extensions_settings2')) return;
    started = true;
    settings();
    $('#extensions_settings2').append(panelHtml());
    bindPanel();
    renderRows();
    applyStyle();
    document.addEventListener('click', onHintClick, true);
    discover();
}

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
