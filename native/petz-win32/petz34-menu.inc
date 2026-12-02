/* Preserve stock MENU commands while bounding reads by the PE resource length. */
static void discard_parsed_menu(menu_t *menu) {
    for (int i = 0; i < menu->n; i++) {
        menu_t *child = MENU(menu->it[i].sub);
        if (child) discard_parsed_menu(child);
    }
    menu->used = 0;
}

static uint32_t parse_menu(const uint8_t **position, const uint8_t *end, unsigned depth) {
    if (depth > 32) return 0;
    const uint32_t handle = new_menu();
    menu_t *menu = MENU(handle);
    if (!menu) return 0;
    const uint8_t *cursor = *position;
    while (end - cursor >= 2 && menu->n < sizeof menu->it / sizeof menu->it[0]) {
        const uint16_t flags = (uint16_t)(cursor[0] | (cursor[1] << 8));
        cursor += 2;
        uint32_t id = 0;
        if (!(flags & MF_POPUP)) {
            if (end - cursor < 2) break;
            id = cursor[0] | (cursor[1] << 8);
            cursor += 2;
        }
        char label[sizeof menu->it[0].text];
        size_t length = 0;
        while (end - cursor >= 2 && (cursor[0] || cursor[1])) {
            if (length < sizeof label - 1) label[length++] = cursor[1] ? '?' : (char)cursor[0];
            cursor += 2;
        }
        if (end - cursor < 2) break;
        label[length] = '\0';
        cursor += 2;
        if (flags & MF_POPUP) {
            id = parse_menu(&cursor, end, depth + 1);
            if (!id) break;
        }
        menu_add(menu, flags, id, label);
        if (flags & MF_END) {
            *position = cursor;
            return handle;
        }
    }
    discard_parsed_menu(menu);
    return 0;
}
