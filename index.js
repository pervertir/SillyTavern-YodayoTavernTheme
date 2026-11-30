// Yodayo Tavern Theme: toggles the scoped styles in style.css and exposes a small settings panel.

import { registerNicknames } from './lib/chat-nicknames.js';
import { initTavernHome } from './home.js';
import { applyPhoneNav } from './phone.js';
import { applyCustomize, initCustomize, openCustomize } from './customize.js';
import { registerExtensionSwitch } from './lib/theme-extensions.js';
import { registerTheme, reloadPage } from './lib/theme-exclusive.js';
import { setMountCallback, setMounted } from './mount.js';
import { hexField } from './lib/hex-field.js';
import { initGroupCreate } from './groups.js';
import { applyColors, applyMemberColors, getCharacterImageOverride, initBackupControls, initColorControls } from './colors.js';
import { applySheetWidths, initSheetResizers } from './sheets.js';
import { applyVnHeight, initVnMode } from './vn.js';
import { initSliderFills, refreshSliderFills } from './sliders.js';
import { initSwipeCounters } from './swipes.js';
import { applyAdvanced, initAdvancedControls } from './advanced.js';
import { initSettingsPopout } from './popout.js';
import { placePagination } from './pagination.js';
import { initSharpAvatars, sharpenAvatars, sharpenEnlargedArt } from './avatars.js';
import { initBackgroundThumbnails, restoreBackgroundThumbnails, sharpenBackgroundThumbnails } from './bgthumbs.js';
import { getCutout, initBackgroundRemoval, revalidateCutout } from './bgremove.js';
import { getLineupMembers, initLineupEvents, renderLineup } from './groupart.js';
import { applyArtOffsets, initArtDrag } from './artdrag.js';
import { applyFavicon, applySplashLogo, LOGO_URL } from './brand.js';
import { applyBackgroundOverride, getEffectiveOverrides, getMemberOverrides, initCharacterSettings } from './charsettings.js';
import { BODY_CLASS, debounce, el, getCurrentAvatarUrl, MODULE_NAME, onActivate, TITLE } from './util.js';

/** Folder path under scripts/extensions/, e.g. third-party/SillyTavern-YodayoTavernTheme */
const EXTENSION_FOLDER = new URL('.', import.meta.url).pathname
    .replace(/^.*\/scripts\/extensions\//, '')
    .replace(/\/$/, '');
const DEFAULT_ACCENT = '#f597e8';

const defaultSettings = Object.freeze({
    enabled: true,
    accent: DEFAULT_ACCENT,
    appearance: 'dark',
    userSide: 'right',
    font: 'inter',
    bubbleWidth: 720,
    flatBackground: false,
    chatPosition: 'middle',
    characterArt: true,
    panelOpacity: 80,
    /** Menu bar: which edge (left, right, top, bottom) and what shows it (always, menu, arrow, autohide) */
    navPosition: 'left',
    navTrigger: 'menu',
    /** Keyboard shortcut that shows or hides the menu bar, e.g. Alt+M */
    navShortcut: 'Alt+M',
    /** Phones: the menu bar's edge (bottom, top) */
    phoneNav: 'bottom',
    tavernHome: true,
    /** Colors for all characters, keyed by the fields in colors.js */
    colors: {},
    /** Per-character overrides: { [avatar file]: { colors: {}, image: '' } } */
    characterThemes: {},
    /** Chat height in visual novel mode, as a share of the window height */
    vnHeight: 0.3,
    /** Widths the user dragged menus to: { [sheet id]: px } */
    sheetWidths: {},
    /** Advanced look settings from advanced.js: { [key]: value } */
    advanced: {},
    /** Customize page (customize.js), the shared shape: { tokens: { [css var]: value }, flags: { 'hide-<part>': true } } */
    customize: { tokens: {}, flags: {} },
    /** Pause SillyTavern's Custom CSS and UI theme preset while on (theme-exclusive.js). Off:
     *  this theme builds on SillyTavern's chat styles and Visual Novel mode, which a preset sets. */
    pauseUserTheme: false,
    /** Extensions picked to turn off with the theme, and the ones it has turned off */
    switchExtensions: [],
    switchedExtensions: [],
    /** Per-group overrides from the chat's cog: { [group id]: { colors, advanced, background, removeBg, members: { [avatar]: { image, removeBg, size } } } } */
    groupThemes: {},
    /** Per-chat overrides from the chat's cog: { [chat id]: { colors, advanced, background } } */
    chatThemes: {},
    /** Background-removed character images: { [source URL]: { path, version } } */
    cutouts: {},
    /** Where characters were dragged beside the chat: { [chat id]: { [avatar]: [x, y] } }, shares of the art area */
    artOffsets: {},
    /** Scale character images to the full screen height, even past their own size */
    artFullHeight: false,
    /** Remove character image backgrounds without asking when the server plugin is installed */
    autoRemoveBg: true,
});

let syncTavernHome = () => {};
/** One theme at a time (theme-exclusive.js) */
let exclusive = { activated: () => {}, changed: () => {} };
/** init() has run, so this page is running the theme's code */
let initialized = false;
let refreshColorControls = () => {};
let refreshAdvancedControls = () => {};
let refreshCharacterSettings = () => {};

const RAIL_TOGGLE_ID = 'yt-rail-toggle';
const RAIL_ARROW_ID = 'yt-rail-arrow';
const NAV_POSITIONS = ['left', 'right', 'top', 'bottom'];
const NAV_TRIGGERS = ['always', 'menu', 'arrow', 'autohide'];
/** Arrow tab icon while the bar is hidden, per edge; it flips once the bar is out */
const ARROW_ICONS = { left: 'fa-chevron-right', right: 'fa-chevron-left', top: 'fa-chevron-down', bottom: 'fa-chevron-up' };
const ARROW_ICONS_OPEN = { left: 'fa-chevron-left', right: 'fa-chevron-right', top: 'fa-chevron-up', bottom: 'fa-chevron-down' };
const BACK_BUTTON_ID = 'yt-back-home';

/** SillyTavern's own recent chats settings (welcome-screen.js) and the theme's defaults */
const RECENT_CHATS_KEY = 'recentChatsSettings';
const ST_RECENT_DEFAULTS = { maxDisplayed: 15, collapsedDisplayed: 3 };
const THEME_RECENT_DEFAULTS = { maxDisplayed: 20, collapsedDisplayed: 20 };

const ART_ID = 'yt-character-art';
/** Custom character images that failed to load this session; the card shows instead */
const brokenArt = new Set();
/** Character images at least this share of the art area's height fill it; smaller ones keep
 * their own size, so none is enlarged more than 1.15× (more looks soft). */
const ART_FILL_RATIO = 1 / 1.15;

const fonts = {
    inter: 'Inter, ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, "Noto Sans", sans-serif',
    system: 'ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, "Noto Sans", sans-serif',
};

function getSettings() {
    const { extensionSettings } = SillyTavern.getContext();
    return extensionSettings[MODULE_NAME] ??= structuredClone(defaultSettings);
}

/** Brings settings saved by older versions up to date and fills in new defaults. Runs at startup. */
function migrateSettings() {
    const settings = getSettings();
    // the single Navigation setting became a position plus a trigger
    if (settings.navMode !== undefined) {
        const legacy = { 'rail-toggle': ['left', 'menu'], 'rail-auto': ['left', 'autohide'], rail: ['left', 'always'], top: ['top', 'always'] };
        [settings.navPosition, settings.navTrigger] = legacy[settings.navMode] ?? ['left', 'menu'];
        delete settings.navMode;
    }
    // the phone menu bar no longer hides itself
    delete settings.phoneNavAutohide;
    // one shared menu width became a width per menu
    delete settings.sheetWidth;
    delete settings.rightSheetWidth;
    for (const key of Object.keys(defaultSettings)) {
        if (!Object.hasOwn(settings, key)) {
            settings[key] = structuredClone(defaultSettings[key]);
        }
    }
}

function saveSettings() {
    SillyTavern.getContext().saveSettingsDebounced();
}

function applyAndSave() {
    applySettings();
    saveSettings();
}

/** Picks dark or light ink so text on the accent color stays readable. */
function getAccentInk(hex) {
    const value = parseInt(hex.slice(1), 16);
    const r = (value >> 16) & 255;
    const g = (value >> 8) & 255;
    const b = value & 255;
    const luminance = (r * 299 + g * 587 + b * 114) / 1000;
    return luminance > 140 ? '#1a1a1a' : '#ffffff';
}

function isMoonlitEnabled() {
    const { extensionSettings } = SillyTavern.getContext();
    const moonlit = extensionSettings.SillyTavernMoonlitEchoesTheme;
    const folderLoaded = document.querySelector('link[href*="SillyTavern-MoonlitEchoesTheme"]') !== null;
    return Boolean(moonlit?.enabled) && folderLoaded;
}

/** Image for the open solo chat's character: a custom image if set, else the card. */
function getCharacterImageUrl() {
    const override = getEffectiveOverrides(getSettings()).image || getCharacterImageOverride(getSettings());
    return (override && !brokenArt.has(override) ? override : getCurrentAvatarUrl()) || null;
}

/** The art area, made fresh when it switches between one character and a group lineup. */
function getArtArea(lineup) {
    let art = document.getElementById(ART_ID);
    if (art && art.classList.contains('yt-art-group') !== lineup) {
        art.remove();
        art = null;
    }
    if (!art) {
        art = el('div', lineup ? 'yt-art-group' : '');
        art.id = ART_ID;
        document.body.append(art);
    }
    return art;
}

/** The cutout of `source` when background removal is on for it and the cutout is ready, else `source`. */
function withCutout(source, removeBg) {
    return removeBg
        ? getCutout(source, () => {
            updateCharacterArt();
            refreshCharacterSettings();
        }) ?? source
        : source;
}

/** Image for one member of a group chat: the group's or their own custom image if set, else the card, cut out like a solo chat's. */
function getMemberImageUrl(settings, avatar) {
    const { image, removeBg } = getMemberOverrides(settings, avatar);
    const source = image && !brokenArt.has(image) ? image : `characters/${encodeURIComponent(avatar)}`;
    return withCutout(source, removeBg);
}

/** A custom or cutout image that won't load is skipped from now on. */
function onArtError(src) {
    if (src && !src.startsWith('characters/')) {
        brokenArt.add(src);
        updateCharacterArt();
    }
}

/** With full height on, images drawn larger than their files are sharpened; otherwise undone. */
function sharpenArt() {
    const settings = getSettings();
    for (const img of document.querySelectorAll(`#${ART_ID} img`)) {
        sharpenEnlargedArt(img, () => settings.enabled && settings.artFullHeight);
    }
}
const sharpenArtSoon = debounce(sharpenArt, 250);

/**
 * Puts the character image on the side opposite the chat when it is docked left or right; in a
 * group chat, every member side by side.
 */
function updateCharacterArt() {
    const settings = getSettings();
    const docked = settings.chatPosition === 'left' || settings.chatPosition === 'right'
        || document.body.classList.contains('waifuMode');
    const shown = settings.enabled && settings.characterArt && docked;

    const members = shown ? getLineupMembers() : null;
    if (members && members.length > 1) {
        renderLineup(getArtArea(true), members, {
            getUrl: avatar => getMemberImageUrl(settings, avatar),
            getSize: avatar => getMemberOverrides(settings, avatar).size,
            onError: onArtError,
            onLoad: sharpenArtSoon,
        });
        applyArtOffsets();
        sharpenArt();
        return;
    }

    const source = shown ? getCharacterImageUrl() : null;
    if (!source) {
        document.getElementById(ART_ID)?.remove();
        return;
    }
    const url = withCutout(source, getEffectiveOverrides(settings).removeBg);
    const art = getArtArea(false);
    let img = art.querySelector('img');
    if (!img) {
        img = el('img');
        img.alt = '';
        img.draggable = false;
        const fit = () => {
            const big = img.naturalHeight >= art.clientHeight * ART_FILL_RATIO;
            art.classList.toggle('yt-art-fill', big);
            sharpenArtSoon();
        };
        img.addEventListener('load', fit);
        img.addEventListener('error', () => onArtError(img.getAttribute('src')));
        new ResizeObserver(() => {
            if (img.complete) {
                fit();
            }
            applyArtOffsets();
        }).observe(art);
        art.append(img);
    }
    if (img.getAttribute('src') !== url) {
        img.setAttribute('src', url);
    }
    applyArtOffsets();
    sharpenArt();
}

/** SillyTavern's Custom CSS is written for its own look, so it stays switched off while the
 * theme is on. theme-exclusive.js may be muting it too; whoever unmutes last restores the original. */
function muteCustomCss(mute) {
    const style = document.getElementById('custom-style');
    if (!style) {
        return;
    }
    const { dataset } = style;
    if (mute) {
        dataset.ytMedia ??= dataset.stThemeMedia ?? style.getAttribute('media') ?? '';
        style.setAttribute('media', 'not all');
    } else if (!mute && dataset.ytMedia !== undefined) {
        if (dataset.stThemeMedia === undefined) {
            if (dataset.ytMedia) {
                style.setAttribute('media', dataset.ytMedia);
            } else {
                style.removeAttribute('media');
            }
        }
        delete dataset.ytMedia;
    }
}

const systemLight = window.matchMedia('(prefers-color-scheme: light)');

function isLight(settings) {
    return settings.appearance === 'light' || (settings.appearance === 'system' && systemLight.matches);
}

function applySettings() {
    const settings = getSettings();
    const body = document.body;

    body.classList.toggle(BODY_CLASS, settings.enabled);
    body.classList.toggle('yt-light', settings.enabled && isLight(settings));
    body.classList.toggle('yt-user-left', settings.userSide === 'left');
    body.classList.toggle('yt-flat-bg', settings.flatBackground);
    body.classList.toggle('yt-pos-left', settings.chatPosition === 'left');
    body.classList.toggle('yt-pos-right', settings.chatPosition === 'right');
    body.classList.toggle('yt-art-full', settings.artFullHeight);
    body.classList.add('yt-nav-rail');
    for (const position of NAV_POSITIONS) {
        body.classList.toggle(`yt-nav-${position}`, settings.navPosition === position);
    }
    for (const trigger of NAV_TRIGGERS) {
        body.classList.toggle(`yt-nav-${trigger}`, settings.navTrigger === trigger);
    }
    updateRailArrow();
    applyPhoneNav(settings);

    body.style.setProperty('--yt-accent', settings.accent);
    body.style.setProperty('--yt-accent-ink', getAccentInk(settings.accent));
    body.style.setProperty('--yt-bubble-max', `${settings.bubbleWidth}px`);
    body.style.setProperty('--yt-panel-alpha', String(settings.panelOpacity / 100));

    if (settings.font === 'default') {
        body.style.removeProperty('--yt-font');
    } else {
        body.style.setProperty('--yt-font', fonts[settings.font] ?? fonts.inter);
    }

    $('#yt_conflict_note').toggleClass('displayNone', !(settings.enabled && isMoonlitEnabled()));
    const overrides = getEffectiveOverrides(settings);
    applyColors(settings, overrides.colors);
    applyMemberColors(settings, overrides.colors);
    applyAdvanced({ ...settings, advanced: { ...settings.advanced, ...overrides.advanced } });
    applyBackgroundOverride(settings);
    // avatar size may have changed
    requestAnimationFrame(() => {
        sharpenAvatars();
        if (settings.enabled) {
            sharpenBackgroundThumbnails();
        } else {
            restoreBackgroundThumbnails();
        }
    });
    placePagination(settings.enabled);
    applySheetWidths(settings);
    applyVnHeight(settings);
    updateCharacterArt();
    syncTavernHome();
    // last, so a custom font family wins over the font setting
    applyCustomize(settings);
    applyFavicon(settings.enabled);
    muteCustomCss(settings.enabled);
    // while off, nothing of the theme stays in the page
    setMounted(settings.enabled);
}

function syncSettingsUI() {
    const settings = getSettings();
    $('#yt_enabled').prop('checked', settings.enabled);
    $('#yt_pause_user_theme').prop('checked', settings.pauseUserTheme);
    $('#yt_accent').val(settings.accent);
    $('#yt_appearance').val(settings.appearance);
    $('#yt_user_side').val(settings.userSide);
    $('#yt_font').val(settings.font);
    $('#yt_bubble_width').val(settings.bubbleWidth);
    $('#yt_bubble_width_value').text(`${settings.bubbleWidth}px`);
    $('#yt_flat_bg').prop('checked', settings.flatBackground);
    $('#yt_chat_position').val(settings.chatPosition);
    $('#yt_character_art').prop('checked', settings.characterArt);
    $('#yt_art_full_height').prop('checked', settings.artFullHeight);
    $('#yt_auto_remove_bg').prop('checked', settings.autoRemoveBg);
    $('#yt_nav_position').val(settings.navPosition);
    $('#yt_nav_trigger').val(settings.navTrigger);
    $('#yt_nav_shortcut').val(settings.navShortcut);
    $('#yt_phone_nav').val(settings.phoneNav);
    $('#yt_tavern_home').prop('checked', settings.tavernHome);
    $('#yt_panel_opacity').val(settings.panelOpacity);
    $('#yt_panel_opacity_value').text(`${settings.panelOpacity}%`);
}

function bindSettingsUI() {
    const update = (key, value) => {
        getSettings()[key] = value;
        applyAndSave();
    };

    $('#yt_enabled').on('change', function () {
        const on = $(this).prop('checked');
        update('enabled', on);
        // turning this theme on turns the other themes off
        if (on) {
            exclusive.activated();
            extensionSwitch.sync();
            reloadWhenOn('Yodayo Tavern is on.');
        } else {
            exclusive.changed();
            if (extensionSwitch.sync()) {
                reloadPage(SillyTavern.getContext().translate('Extensions updated.'));
            }
        }
    });
    $('#yt_pause_user_theme').on('change', function () {
        update('pauseUserTheme', $(this).prop('checked'));
        exclusive.changed();
        // unpausing the preset puts the Custom CSS back too; it stays off while the theme is on
        muteCustomCss(getSettings().enabled);
    });
    const accent = /** @type {HTMLInputElement} */ (document.getElementById('yt_accent'));
    accent.after(hexField(accent, { prefix: 'yt', label: 'Accent color' }));
    $('#yt_accent').on('input', function () {
        update('accent', String($(this).val()));
    });
    $('#yt_accent_reset').on('click', () => {
        update('accent', DEFAULT_ACCENT);
        syncSettingsUI();
    });
    $('#yt_appearance').on('change', function () {
        update('appearance', String($(this).val()));
    });
    systemLight.addEventListener('change', () => {
        if (getSettings().enabled && getSettings().appearance === 'system') {
            applySettings();
        }
    });
    $('#yt_user_side').on('change', function () {
        update('userSide', String($(this).val()));
    });
    $('#yt_font').on('change', function () {
        update('font', String($(this).val()));
    });
    $('#yt_bubble_width').on('input', function () {
        const width = Number($(this).val());
        $('#yt_bubble_width_value').text(`${width}px`);
        update('bubbleWidth', width);
    });
    $('#yt_flat_bg').on('change', function () {
        update('flatBackground', $(this).prop('checked'));
    });
    $('#yt_chat_position').on('change', function () {
        update('chatPosition', String($(this).val()));
    });
    $('#yt_character_art').on('change', function () {
        update('characterArt', $(this).prop('checked'));
    });
    $('#yt_art_full_height').on('change', function () {
        update('artFullHeight', $(this).prop('checked'));
    });
    $('#yt_auto_remove_bg').on('change', function () {
        update('autoRemoveBg', $(this).prop('checked'));
        refreshCharacterSettings();
    });
    $('#yt_tavern_home').on('change', function () {
        update('tavernHome', $(this).prop('checked'));
    });
    $('#yt_nav_position').on('change', function () {
        setRailOpen(false);
        update('navPosition', String($(this).val()));
    });
    $('#yt_nav_trigger').on('change', function () {
        setRailOpen(false);
        update('navTrigger', String($(this).val()));
    });
    $('#yt_nav_shortcut').on('input', function () {
        update('navShortcut', String($(this).val()).trim());
    });
    $('#yt_phone_nav').on('change', function () {
        update('phoneNav', String($(this).val()));
    });
    $('#yt_panel_opacity').on('input', function () {
        const opacity = Number($(this).val());
        $('#yt_panel_opacity_value').text(`${opacity}%`);
        update('panelOpacity', opacity);
    });
}

/** Puts every theme setting back to its default, after the user confirms. */
async function resetAllSettings() {
    const { callGenericPopup, POPUP_TYPE, extensionSettings } = SillyTavern.getContext();
    const confirmed = await callGenericPopup(
        'Reset every Yodayo Tavern Theme setting to its default? This includes colors, per-character colors, menu widths and Advanced settings. Export first if you might want them back.',
        POPUP_TYPE.CONFIRM,
    );
    if (!confirmed) {
        return;
    }
    extensionSettings[MODULE_NAME] = { ...structuredClone(defaultSettings), recentChatsDefaultsApplied: true };
    applySettings();
    syncSettingsUI();
    refreshColorControls();
    refreshAdvancedControls();
    saveSettings();
    toastr.success('All theme settings are back to their defaults.', TITLE);
}

/** Copies the recognised settings from an exported file and applies them. */
function importSettings(data) {
    const settings = getSettings();
    for (const [key, fallback] of Object.entries(defaultSettings)) {
        const value = data[key];
        const sameType = typeof value === typeof fallback && Array.isArray(value) === Array.isArray(fallback);
        if (value !== undefined && value !== null && sameType) {
            settings[key] = structuredClone(value);
        }
    }
    applySettings();
    syncSettingsUI();
    refreshColorControls();
    refreshAdvancedControls();
    saveSettings();
}

function setRailOpen(open) {
    document.body.classList.toggle('yt-rail-open', open);
    document.getElementById(RAIL_TOGGLE_ID)?.setAttribute('aria-expanded', String(open));
    document.getElementById(RAIL_ARROW_ID)?.setAttribute('aria-expanded', String(open));
    updateRailArrow();
}

/** Points the arrow tab toward the bar when it's hidden, and back toward the edge when it's out. */
function updateRailArrow() {
    const arrow = document.getElementById(RAIL_ARROW_ID);
    if (!arrow) {
        return;
    }
    const position = getSettings().navPosition;
    const open = document.body.classList.contains('yt-rail-open');
    arrow.className = `fa-solid ${(open ? ARROW_ICONS_OPEN : ARROW_ICONS)[position] ?? 'fa-chevron-right'}`;
}

/** Does a keydown match a shortcut written like "Alt+M" or "Ctrl+Shift+K"? */
function matchesShortcut(event, shortcut) {
    const parts = String(shortcut || '').split('+').map(part => part.trim().toLowerCase()).filter(Boolean);
    const key = parts.pop();
    if (!key) {
        return false;
    }
    const wants = {
        alt: parts.includes('alt') || parts.includes('option'),
        ctrl: parts.includes('ctrl') || parts.includes('control'),
        shift: parts.includes('shift'),
        meta: parts.includes('meta') || parts.includes('cmd'),
    };
    if (event.altKey !== wants.alt || event.ctrlKey !== wants.ctrl || event.shiftKey !== wants.shift || event.metaKey !== wants.meta) {
        return false;
    }
    // Alt changes the typed character on macOS, so compare the physical key too
    const code = event.code.toLowerCase().replace(/^key|^digit/, '');
    return event.key.toLowerCase() === key || code === key;
}

function toggleRail() {
    setRailOpen(!document.body.classList.contains('yt-rail-open'));
}

/** A button that shows or hides the menu bar */
function railButton(id) {
    const button = el('button');
    button.id = id;
    button.type = 'button';
    button.title = 'Menu';
    button.setAttribute('aria-label', 'Menu');
    button.setAttribute('aria-controls', 'top-settings-holder');
    button.setAttribute('aria-expanded', 'false');
    button.addEventListener('click', toggleRail);
    return button;
}

/** Moescape-logo button and arrow tab that open the bar; Escape or a click elsewhere closes it again. */
function initRailToggle() {
    document.body.append(railButton(RAIL_ARROW_ID));
    updateRailArrow();

    document.addEventListener('keydown', (event) => {
        const settings = getSettings();
        if (settings.enabled && settings.navTrigger !== 'always' && matchesShortcut(event, settings.navShortcut)) {
            event.preventDefault();
            toggleRail();
        }
    });

    const button = railButton(RAIL_TOGGLE_ID);
    const logo = el('img');
    logo.src = LOGO_URL;
    logo.alt = '';
    button.append(logo);
    document.body.append(button);

    document.addEventListener('keydown', (event) => {
        if (event.key === 'Escape' && !document.querySelector('.drawer-content.openDrawer')) {
            setRailOpen(false);
        }
    });

    document.addEventListener('pointerdown', (event) => {
        if (!document.body.classList.contains('yt-rail-open') || !(event.target instanceof Element)) {
            return;
        }
        const insideRail = event.target.closest(`#top-settings-holder, #${RAIL_TOGGLE_ID}, #${RAIL_ARROW_ID}, .popup, #toast-container`);
        if (!insideRail) {
            setRailOpen(false);
        }
    });
}

/**
 * Shows up to 20 recent chats on the home page, collapsed or not. Runs once, and only
 * replaces SillyTavern's untouched defaults, so counts the user picked are kept.
 */
function applyRecentChatsDefaults() {
    const settings = getSettings();
    if (settings.recentChatsDefaultsApplied) {
        return;
    }
    const { accountStorage } = SillyTavern.getContext();
    let current = null;
    try {
        current = JSON.parse(accountStorage.getItem(RECENT_CHATS_KEY) ?? 'null');
    } catch {
        current = null;
    }
    const untouched = !current
        || (Number(current.maxDisplayed) === ST_RECENT_DEFAULTS.maxDisplayed
            && Number(current.collapsedDisplayed) === ST_RECENT_DEFAULTS.collapsedDisplayed);
    if (untouched) {
        accountStorage.setItem(RECENT_CHATS_KEY, JSON.stringify(THEME_RECENT_DEFAULTS));
    }
    settings.recentChatsDefaultsApplied = true;
    saveSettings();
}

const POSITIONS = Object.freeze([
    { value: 'left', icon: 'fa-arrow-left', label: 'Chat on the left' },
    { value: 'middle', icon: 'fa-arrow-down', label: 'Chat in the middle' },
    { value: 'right', icon: 'fa-arrow-right', label: 'Chat on the right' },
]);

/** Round arrow button to the left of the message box, like Yodayo's, that moves the chat left, middle or right. */
function initPositionToggle() {
    const formSheld = document.getElementById('form_sheld');
    if (!formSheld) {
        return;
    }
    const wrap = el('div');
    wrap.id = 'yt-position-toggle';

    const button = el('div', 'yt-position-button fa-solid interactable');
    button.tabIndex = 0;
    button.setAttribute('role', 'button');
    button.setAttribute('aria-haspopup', 'true');

    const menu = el('div', 'yt-position-menu');
    menu.hidden = true;
    for (const position of POSITIONS) {
        const option = el('div', `yt-position-option fa-solid ${position.icon} interactable`);
        option.title = position.label;
        option.tabIndex = 0;
        option.setAttribute('role', 'button');
        option.setAttribute('aria-label', position.label);
        option.dataset.value = position.value;
        onActivate(option, (event) => {
            event.preventDefault();
            event.stopPropagation();
            getSettings().chatPosition = position.value;
            applyAndSave();
            syncSettingsUI();
            menu.hidden = true;
            refresh();
        });
        menu.append(option);
    }

    const refresh = () => {
        const current = POSITIONS.find(p => p.value === getSettings().chatPosition) ?? POSITIONS[1];
        button.className = `yt-position-button fa-solid ${current.icon} interactable`;
        button.title = `${current.label} (click to change)`;
        button.setAttribute('aria-label', button.title);
        button.setAttribute('aria-expanded', String(!menu.hidden));
        for (const option of menu.children) {
            option.classList.toggle('active', option.dataset.value === current.value);
        }
    };

    onActivate(button, (event) => {
        event.preventDefault();
        event.stopPropagation();
        menu.hidden = !menu.hidden;
        button.setAttribute('aria-expanded', String(!menu.hidden));
    });
    document.addEventListener('click', (event) => {
        if (!menu.hidden && !wrap.contains(/** @type {Node} */ (event.target))) {
            menu.hidden = true;
            button.setAttribute('aria-expanded', 'false');
        }
    });

    wrap.append(button, menu);
    formSheld.append(wrap);
    refresh();
    $('#yt_chat_position').on('change', refresh);
}

/**
 * SillyTavern imports any image file dropped on the page as a character, and an image
 * dragged from the page itself (a card, an avatar) counts too, which made copies of
 * characters. Drags that start on the page are dropped before SillyTavern sees them; files
 * dragged in from outside still import as before.
 */
function initDragGuard() {
    let dragFromPage = false;
    document.addEventListener('dragstart', () => { dragFromPage = true; }, true);
    document.addEventListener('dragend', () => { dragFromPage = false; }, true);
    for (const type of ['dragenter', 'dragover', 'drop']) {
        document.addEventListener(type, (event) => {
            if (!dragFromPage || !getSettings().enabled) {
                return;
            }
            // a plain text field still takes a dragged selection
            if (event.target instanceof HTMLElement && event.target.closest('textarea, input, [contenteditable="true"]')) {
                return;
            }
            event.stopImmediatePropagation();
            if (type === 'drop') {
                event.preventDefault();
                dragFromPage = false;
            }
        }, true);
    }
}

/** Arrow at the top of a chat that closes it and returns to the home page. */
function initBackButton() {
    const sheld = document.getElementById('sheld');
    if (!sheld) {
        return;
    }
    const button = el('button', 'fa-solid fa-arrow-left');
    button.id = BACK_BUTTON_ID;
    button.type = 'button';
    button.title = 'Back to home';
    button.setAttribute('aria-label', 'Back to home');
    // SillyTavern's own "Close chat" option, from the burger menu
    button.addEventListener('click', () => $('#option_close_chat').trigger('click'));
    sheld.prepend(button);
}

/** Resolves once style.css and every stylesheet it imports have loaded (3s at most). */
async function waitForStyles() {
    const deadline = Date.now() + 3000;
    const loaded = () => {
        const link = [...document.querySelectorAll('link[rel="stylesheet"]')].find(l => l.href.includes(`${EXTENSION_FOLDER.split('/').pop()}/style.css`));
        if (!link?.sheet) {
            return false;
        }
        try {
            return [...link.sheet.cssRules].every(rule => !(rule instanceof CSSImportRule) || rule.styleSheet?.cssRules);
        } catch {
            return true;
        }
    };
    while (!loaded() && Date.now() < deadline) {
        await new Promise(resolve => setTimeout(resolve, 25));
    }
}

async function init() {
    // SillyTavern awaits this before lifting its loading screen, so the old look never shows
    await waitForStyles();
    const { renderExtensionTemplateAsync } = SillyTavern.getContext();
    const container = document.getElementById('extensions_settings2');
    if (container) {
        const html = await renderExtensionTemplateAsync(EXTENSION_FOLDER, 'settings');
        $(container).append(html);
        extensionSwitch.renderPicker(document.getElementById('yt_extension_switch'));
    } else {
        console.warn(`[${TITLE}] Extensions panel not found; the theme still applies, settings stay hidden.`);
    }

    migrateSettings();
    syncSettingsUI();
    bindSettingsUI();
    refreshColorControls = initColorControls({ getSettings, onChange: applyAndSave });
    initBackupControls({ getSettings, onImport: importSettings });
    refreshAdvancedControls = initAdvancedControls({ getSettings, onChange: applyAndSave });
    initSettingsPopout();
    // the chat field blur lives on its own layer: #sheld clips its overflow, so a blur
    // that spills past the chat's edges can't be part of it
    if (!document.getElementById('yt-chat-blur')) {
        const blur = el('div');
        blur.id = 'yt-chat-blur';
        document.body.append(blur);
    }

    initSharpAvatars(() => getSettings().enabled);
    initBackgroundThumbnails();
    initBackgroundRemoval({
        getSettings,
        saveSettings,
        onAvailable: () => {
            updateCharacterArt();
            refreshCharacterSettings();
        },
    });

    refreshCharacterSettings = initCharacterSettings({ getSettings, onChange: applyAndSave });
    document.getElementById('yt_reset_all')?.addEventListener('click', resetAllSettings);
    registerNicknames({ isOn: () => document.body.classList.contains('yodayo-tavern') });
    exclusive = registerTheme({
        id: 'yodayo',
        name: 'Yodayo Tavern',
        folder: 'SillyTavern-YodayoTavernTheme',
        settingsKey: MODULE_NAME,
        bodyClass: BODY_CLASS,
        isEnabled: () => getSettings().enabled,
        disable: () => {
            getSettings().enabled = false;
            applyAndSave();
            syncSettingsUI();
            if (extensionSwitch.sync()) {
                reloadPage(SillyTavern.getContext().translate('Extensions updated.'));
            }
        },
        pauseUserTheme: () => getSettings().pauseUserTheme,
    });
    initCustomize({
        getSettings,
        onChange: applyAndSave,
        onClose: () => {
            syncSettingsUI();
            refreshColorControls();
            refreshAdvancedControls();
        },
    });
    document.getElementById('yt_customize')?.addEventListener('click', () => openCustomize());
    syncTavernHome = initTavernHome(() => getSettings().enabled && getSettings().tavernHome);
    applySettings();

    initRailToggle();
    initBackButton();
    initDragGuard();
    initPositionToggle();
    applyRecentChatsDefaults();
    initSheetResizers({ getSettings, saveSettings });
    initSliderFills();
    initSwipeCounters();
    initVnMode({ getSettings, saveSettings, onModeChange: updateCharacterArt });
    initGroupCreate();
    initLineupEvents(updateCharacterArt);
    initArtDrag({ getSettings, saveSettings });
    window.addEventListener('resize', sharpenArtSoon);

    const { eventSource, eventTypes } = SillyTavern.getContext();
    eventSource.on(eventTypes.CHAT_CHANGED, () => {
        applySettings();
        refreshColorControls();
        refreshCharacterSettings();
    });
    // members joined, left or were renamed: their colors follow
    eventSource.on(eventTypes.GROUP_UPDATED, () => {
        applySettings();
        refreshColorControls();
    });
    eventSource.on(eventTypes.CHARACTER_EDITED, async () => {
        // a new avatar keeps the same file name, so its old cutout may be stale
        const { characters, characterId } = SillyTavern.getContext();
        const avatar = characters[characterId]?.avatar;
        if (avatar) {
            await revalidateCutout(`characters/${encodeURIComponent(avatar)}`);
        }
        updateCharacterArt();
    });

    // everything above added its controls to the page; while the theme is off they go back out
    setMountCallback(() => refreshSliderFills());
    setMounted(getSettings().enabled);
    initialized = true;
}

/**
 * Reloads the page once the settings are saved, so the theme starts from a fresh page whenever
 * it's loaded into one that's already running. Called on a user's action only (installing,
 * turning on, updating), so it can't repeat by itself.
 */
/** Extensions the person picked to turn off while the theme is on */
const extensionSwitch = registerExtensionSwitch({
    settings: getSettings,
    isEnabled: () => !!getSettings().enabled,
    reload: message => reloadPage(message),
});

function reloadWhenOn(message) {
    if (getSettings().enabled) {
        reloadPage(message, { stillWanted: () => getSettings().enabled });
    }
}

/** Manifest hook: SillyTavern calls it right after installing the extension and loading it. */
export function onInstall() {
    reloadWhenOn('Yodayo Tavern is installed.');
}

/**
 * Manifest hook: SillyTavern calls it after updating the extension. The running code is the old
 * version, so the page reloads to load the new one. An update made while the page loads, before
 * init(), already loads the new code.
 */
export function onUpdate() {
    if (initialized) {
        reloadWhenOn('Yodayo Tavern was updated.');
    }
}

// Start while SillyTavern's loading screen is still up: it waits for APP_INITIALIZED
// listeners before fading the screen out (APP_READY only fires after). Both events re-fire
// for late listeners, so a theme enabled later still starts.
const { eventSource: readySource, eventTypes: readyTypes, extensionSettings: startSettings } = SillyTavern.getContext();
readySource.once(readyTypes.APP_INITIALIZED, init);
// the theme is on unless its settings say otherwise (it starts enabled)
applySplashLogo(startSettings[MODULE_NAME]?.enabled ?? defaultSettings.enabled);
