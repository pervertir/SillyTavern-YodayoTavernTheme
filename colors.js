// Chat colors, modelled on the Yodayo Chat Customizer: one set for all characters,
// optional per-character overrides, a per-character image, and JSON export/import.

import { debounce, downloadJson, el, getCurrentAvatar, HEX_COLOR, TITLE } from './util.js';
import { hexField } from './lib/hex-field.js';

/** Each color maps to a CSS variable; null in settings means "use the theme default". */
export const COLOR_FIELDS = Object.freeze([
    { group: 'Character', key: 'charName', label: 'Name', cssVar: '--yt-char-name', preview: 'accent' },
    { group: 'Character', key: 'charText', label: 'Text', cssVar: '--yt-char-text', preview: '#f0f0f0' },
    { group: 'Character', key: 'charQuote', label: 'Dialogue "…"', cssVar: '--yt-char-quote', preview: 'accent' },
    { group: 'Character', key: 'charNarration', label: 'Narration *…*', cssVar: '--yt-char-em', preview: '#a8a8a8' },
    { group: 'Character', key: 'charBold', label: 'Bold **…**', cssVar: '--yt-char-bold', preview: '#f0f0f0' },
    { group: 'Character', key: 'charGlow', label: 'Dialogue glow', cssVar: '--yt-char-glow', preview: '#f597e8' },
    { group: 'Character', key: 'charBubble', label: 'Bubble', cssVar: '--yt-char-bubble', preview: '#232527' },
    { group: 'Character', key: 'charBorder', label: 'Bubble border', cssVar: '--yt-char-border', preview: '#3a3c3e' },
    { group: 'You', key: 'userName', label: 'Name', cssVar: '--yt-user-name', preview: '#f0f0f0' },
    { group: 'You', key: 'userText', label: 'Text', cssVar: '--yt-user-text', preview: '#f0f0f0' },
    { group: 'You', key: 'userQuote', label: 'Dialogue "…"', cssVar: '--yt-user-quote', preview: '#f0f0f0' },
    { group: 'You', key: 'userNarration', label: 'Narration *…*', cssVar: '--yt-user-em', preview: '#a8a8a8' },
    { group: 'You', key: 'userBold', label: 'Bold **…**', cssVar: '--yt-user-bold', preview: '#f0f0f0' },
    { group: 'You', key: 'userGlow', label: 'Dialogue glow', cssVar: '--yt-user-glow', preview: '#f0f0f0' },
    { group: 'You', key: 'userBubble', label: 'Bubble', cssVar: '--yt-user-bubble', preview: '#3a3d33' },
    { group: 'You', key: 'userBorder', label: 'Bubble border', cssVar: '--yt-user-border', preview: '#6b4a66' },
    { group: 'Formatting', key: 'underline', label: 'Underline', cssVar: '--yt-underline', preview: '#f0f0f0' },
    { group: 'Formatting', key: 'strike', label: 'Strikethrough', cssVar: '--yt-strike', preview: '#a8a8a8' },
    { group: 'Formatting', key: 'code', label: 'Inline code', cssVar: '--yt-code', preview: '#b3b3b3' },
    { group: 'Formatting', key: 'link', label: 'Links', cssVar: '--yt-link', preview: 'accent' },
]);

const EXPORT_FILE = 'yodayo-tavern-theme.json';

function getCurrentCharacterName() {
    const { characters, characterId } = SillyTavern.getContext();
    return characters[characterId]?.name ?? '';
}

/** The per-character entry for an avatar, created on demand when `create` is set. */
function getCharacterTheme(settings, avatar, create = false) {
    if (!avatar) {
        return null;
    }
    if (!settings.characterThemes[avatar] && create) {
        settings.characterThemes[avatar] = { colors: {}, image: '' };
    }
    return settings.characterThemes[avatar] ?? null;
}

/** Drops a character's entry once nothing is customized, so settings stay small. */
function pruneCharacterTheme(settings, avatar) {
    const theme = settings.characterThemes[avatar];
    const emptyAdvanced = !Object.keys(theme?.advanced ?? {}).length;
    if (theme && !Object.keys(theme.colors).length && !theme.image && !theme.background && emptyAdvanced) {
        delete settings.characterThemes[avatar];
    }
}

/** Custom image URL for the open character, if one is set. */
export function getCharacterImageOverride(settings) {
    return getCharacterTheme(settings, getCurrentAvatar())?.image || null;
}

/**
 * Writes the effective colors to <body>: the universal colors, then the character's and
 * chat's overrides (charsettings.js works those out and passes them in).
 */
export function applyColors(settings, overrides = {}) {
    const effective = { ...settings.colors, ...overrides };
    for (const field of COLOR_FIELDS) {
        const value = effective[field.key];
        if (HEX_COLOR.test(value ?? '')) {
            document.body.style.setProperty(field.cssVar, value);
        } else {
            document.body.style.removeProperty(field.cssVar);
        }
    }
}

const MEMBER_STYLE_ID = 'yt-member-colors';
/** Colors a group member can set for their own messages */
const MEMBER_GROUPS = ['Character', 'Formatting'];

/**
 * In a group chat, gives each member's messages that character's own colors (the ones set
 * with "Only <character>"). Colors the group or group chat sets in the look editor apply to
 * every member, so they win. Written as one small stylesheet keyed on the message's name,
 * so nothing runs per message; it's removed outside group chats and while the theme is off.
 */
export function applyMemberColors(settings, overrides = {}) {
    const { groupId, groups, characters } = SillyTavern.getContext();
    const members = settings.enabled && groupId ? groups.find(x => x.id === groupId)?.members ?? [] : [];
    const fields = COLOR_FIELDS.filter(field => MEMBER_GROUPS.includes(field.group) && !HEX_COLOR.test(overrides[field.key] ?? ''));
    const rules = [];
    for (const avatar of members) {
        const name = characters.find(x => x.avatar === avatar)?.name;
        const colors = settings.characterThemes?.[avatar]?.colors ?? {};
        const declarations = fields
            .filter(field => HEX_COLOR.test(colors[field.key] ?? ''))
            .map(field => `${field.cssVar}: ${colors[field.key]};`);
        if (name && declarations.length) {
            rules.push(`body.yodayo-tavern #chat .mes[ch_name="${CSS.escape(name)}"]:not([is_user="true"]) { ${declarations.join(' ')} }`);
        }
    }
    let style = document.getElementById(MEMBER_STYLE_ID);
    if (!rules.length) {
        style?.remove();
        return;
    }
    if (!style) {
        style = el('style');
        style.id = MEMBER_STYLE_ID;
        document.head.append(style);
    }
    style.textContent = rules.join('\n');
}

/**
 * Builds and wires the Colors section of the settings panel.
 * @param {object} options
 * @param {() => object} options.getSettings Returns the extension settings
 * @param {() => void} options.onChange Applies and saves after any change
 * @returns {() => void} Refreshes the controls, e.g. after switching chats
 */
export function initColorControls({ getSettings, onChange }) {
    const rows = document.getElementById('yt_color_rows');
    const scope = /** @type {HTMLSelectElement|null} */ (document.getElementById('yt_color_scope'));
    if (!rows || !scope) {
        return () => {};
    }

    /**
     * The character whose own colors are edited: the open character, or in a group chat the
     * picked member. Null while editing the colors for all characters.
     */
    const scopeAvatar = () => {
        if (scope.value === 'character') {
            return getCurrentAvatar();
        }
        return scope.value.startsWith('member:') ? scope.value.slice('member:'.length) : null;
    };
    const isCharacterScope = () => Boolean(scopeAvatar());

    /** The color map being edited: all characters, or this character's overrides. */
    const getEditedColors = (create = false) => {
        const settings = getSettings();
        if (!isCharacterScope()) {
            return settings.colors;
        }
        return getCharacterTheme(settings, scopeAvatar(), create)?.colors ?? {};
    };

    const previewValue = (field) => {
        const settings = getSettings();
        const own = getCharacterTheme(settings, scopeAvatar())?.colors ?? {};
        const value = (isCharacterScope() ? own[field.key] : undefined) ?? settings.colors[field.key];
        if (HEX_COLOR.test(value ?? '')) {
            return value;
        }
        return field.preview === 'accent' ? settings.accent : field.preview;
    };

    let group = '';
    for (const field of COLOR_FIELDS) {
        if (field.group !== group) {
            group = field.group;
            rows.append(el('div', 'yt-color-group', group));
        }
        const row = el('div', 'yt-setting-row yt-color-row');
        const label = el('label', '', field.label);
        label.htmlFor = `yt_color_${field.key}`;

        const input = el('input');
        input.type = 'color';
        input.id = `yt_color_${field.key}`;
        input.addEventListener('input', () => {
            getEditedColors(true)[field.key] = input.value;
            row.classList.add('yt-color-set');
            onChange();
        });

        const reset = el('div', 'menu_button menu_button_icon fa-solid fa-rotate-left');
        reset.title = 'Back to default';
        reset.addEventListener('click', () => {
            delete getEditedColors()[field.key];
            const avatar = scopeAvatar();
            if (isCharacterScope() && avatar) {
                pruneCharacterTheme(getSettings(), avatar);
            }
            refresh();
            onChange();
        });

        row.append(label, input, hexField(input, { prefix: 'yt' }), reset);
        rows.append(row);
    }

    const imageRow = document.getElementById('yt_char_image_row');
    const imageInput = /** @type {HTMLInputElement|null} */ (document.getElementById('yt_char_image'));
    imageInput?.addEventListener('input', debounce(() => {
        const avatar = scopeAvatar();
        if (!avatar) {
            return;
        }
        getCharacterTheme(getSettings(), avatar, true).image = imageInput.value.trim();
        pruneCharacterTheme(getSettings(), avatar);
        onChange();
    }));

    document.getElementById('yt_colors_reset')?.addEventListener('click', () => {
        const settings = getSettings();
        const avatar = scopeAvatar();
        if (isCharacterScope() && avatar) {
            const theme = getCharacterTheme(settings, avatar);
            if (theme) {
                theme.colors = {};
                pruneCharacterTheme(settings, avatar);
            }
        } else {
            settings.colors = {};
        }
        refresh();
        onChange();
    });

    scope.addEventListener('change', () => refresh());

    function refresh() {
        // in a group chat each member can be picked; otherwise the open character
        const { groupId, groups, characters } = SillyTavern.getContext();
        const previous = scope.value;
        const all = el('option', '', 'All characters');
        all.value = 'all';
        const options = [all];
        if (groupId) {
            for (const member of groups.find(x => x.id === groupId)?.members ?? []) {
                const option = el('option', '', `Only ${characters.find(x => x.avatar === member)?.name ?? member}`);
                option.value = `member:${member}`;
                options.push(option);
            }
        } else {
            const current = getCurrentAvatar();
            const option = el('option', '', current ? `Only ${getCurrentCharacterName()}` : 'Only this character (open a chat first)');
            option.value = 'character';
            option.disabled = !current;
            options.push(option);
        }
        scope.replaceChildren(...options);
        scope.value = options.some(x => x.value === previous && !x.disabled) ? previous : 'all';
        const avatar = scopeAvatar();

        const edited = getEditedColors();
        for (const field of COLOR_FIELDS) {
            const input = /** @type {HTMLInputElement} */ (document.getElementById(`yt_color_${field.key}`));
            input.value = previewValue(field);
            input.closest('.yt-color-row')?.classList.toggle('yt-color-set', HEX_COLOR.test(edited[field.key] ?? ''));
        }

        imageRow?.classList.toggle('displayNone', !isCharacterScope());
        if (imageInput) {
            imageInput.value = getCharacterTheme(getSettings(), avatar)?.image ?? '';
        }
    }

    refresh();
    return refresh;
}

/** Wires the Export and Import buttons. `onImport` receives the parsed settings object. */
export function initBackupControls({ getSettings, onImport }) {
    document.getElementById('yt_export')?.addEventListener('click', () => downloadJson(getSettings(), EXPORT_FILE));

    const fileInput = /** @type {HTMLInputElement|null} */ (document.getElementById('yt_import_file'));
    document.getElementById('yt_import')?.addEventListener('click', () => fileInput?.click());
    fileInput?.addEventListener('change', async () => {
        const file = fileInput.files?.[0];
        fileInput.value = '';
        if (!file) {
            return;
        }
        try {
            const data = JSON.parse(await file.text());
            if (!data || typeof data !== 'object' || Array.isArray(data)) {
                throw new Error('not a settings object');
            }
            onImport(data);
            toastr.success('Theme settings imported.', TITLE);
        } catch (error) {
            console.error(`[${TITLE}] import failed`, error);
            toastr.error('That file is not a Yodayo Tavern settings export.', TITLE);
        }
    });
}
