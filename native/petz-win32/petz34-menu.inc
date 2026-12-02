#include <emscripten/heap.h>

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
        uint16_t flags = (uint16_t)(cursor[0] | (cursor[1] << 8));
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
        } else if (!id && !length) {
            /* A classic MENUITEM SEPARATOR has no command or label. */
            flags |= MF_SEPARATOR;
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

enum {
    menu_info_state = 0x001, menu_info_id = 0x002, menu_info_submenu = 0x004,
    menu_info_checkmarks = 0x008, menu_info_legacy_type = 0x010, menu_info_data = 0x020,
    menu_info_string = 0x040, menu_info_bitmap = 0x080, menu_info_type = 0x100,
    menu_type_bitmap = 0x0004, menu_type_owner_draw = 0x0100,
    menu_type_mask = 0x6b64, menu_state_mask = 0x108b
};

static int menu_guest_range(uint32_t address, size_t bytes) {
    const size_t end = emscripten_get_heap_size();
    return address >= 0x10000 && address <= end && bytes <= end - address;
}

static int menu_info_valid(uint32_t info) {
    if (!menu_guest_range(info, 44)) { hle_set_last_error(87); return 0; }
    const uint32_t size = MEM32(info), mask = MEM32(info + 4);
    if ((size != 44 && size != 48) || !menu_guest_range(info, size) || (mask & ~0x1ffu) ||
        ((mask & menu_info_bitmap) && size == 44) ||
        ((mask & menu_info_legacy_type) && (mask & (menu_info_type | menu_info_string | menu_info_bitmap)))) {
        hle_set_last_error(87);
        return 0;
    }
    return 1;
}

static mitem *menu_info_entry(void) {
    menu_t *menu = MENU(A32(0));
    if (!menu) { hle_set_last_error(1401); return NULL; }
    const uint32_t index = A32(1);
    mitem *item = A32(2) ? (index < (uint32_t)menu->n ? &menu->it[index] : NULL) : menu_find(menu, index, 0);
    if (!item) hle_set_last_error(1456);
    return item;
}

static void u_GetMenuItemInfoA(void) {
    const uint32_t info = A32(3);
    if (!menu_info_valid(info)) RET(0, 4);
    const mitem *item = menu_info_entry();
    if (!item) RET(0, 4);
    const uint32_t mask = MEM32(info + 4);
    if (mask & (menu_info_legacy_type | menu_info_string)) {
        const uint32_t type = item->flags & menu_type_mask;
        if ((mask & menu_info_legacy_type) && (type & (menu_type_bitmap | menu_type_owner_draw | MF_SEPARATOR))) {
            MEM32(info + 36) = type & menu_type_bitmap ? item->bitmap : type & menu_type_owner_draw ? item->data : 0;
            MEM32(info + 40) = 0;
        } else {
            const uint32_t buffer = MEM32(info + 36), capacity = MEM32(info + 40);
            const size_t length = strlen(item->text);
            if (!buffer) MEM32(info + 40) = length;
            else if (!capacity) MEM32(info + 40) = 0;
            else {
                const size_t copied = length < capacity ? length : capacity - 1;
                if (!menu_guest_range(buffer, copied + 1)) { hle_set_last_error(87); RET(0, 4); }
                char *text = hle_ptr(buffer);
                memcpy(text, item->text, copied);
                text[copied] = '\0';
                MEM32(info + 40) = copied;
            }
        }
    }
    if (mask & (menu_info_type | menu_info_legacy_type)) MEM32(info + 8) = item->flags & menu_type_mask;
    if (mask & menu_info_state) MEM32(info + 12) = item->flags & menu_state_mask;
    if (mask & menu_info_id) MEM32(info + 16) = item->id;
    if (mask & menu_info_submenu) MEM32(info + 20) = item->sub;
    if (mask & menu_info_checkmarks) {
        MEM32(info + 24) = item->checked;
        MEM32(info + 28) = item->unchecked;
    }
    if (mask & menu_info_data) MEM32(info + 32) = item->data;
    if (mask & menu_info_bitmap) MEM32(info + 44) = item->bitmap;
    RET(1, 4);
}

static int menu_update_info(mitem *item, uint32_t info) {
    const uint32_t mask = MEM32(info + 4);
    if (mask & menu_info_submenu) { hle_set_last_error(87); return 0; }
    const uint32_t type = MEM32(info + 8) & menu_type_mask;
    if (mask & (menu_info_legacy_type | menu_info_string)) {
        const uint32_t buffer = MEM32(info + 36);
        if ((mask & menu_info_legacy_type) && (type & (menu_type_bitmap | menu_type_owner_draw | MF_SEPARATOR))) {
            if (type & menu_type_bitmap) item->bitmap = buffer;
            if (type & menu_type_owner_draw) item->data = buffer;
            item->text[0] = '\0';
        } else if (!buffer) item->text[0] = '\0';
        else {
            if (!menu_guest_range(buffer, 1)) { hle_set_last_error(87); return 0; }
            size_t available = emscripten_get_heap_size() - buffer;
            if (available > sizeof item->text - 1) available = sizeof item->text - 1;
            const char *text = hle_ptr(buffer);
            const size_t length = strnlen(text, available);
            memcpy(item->text, text, length);
            item->text[length] = '\0';
        }
    }
    if (mask & (menu_info_type | menu_info_legacy_type)) item->flags = (item->flags & ~menu_type_mask) | type;
    if (mask & menu_info_state) item->flags = (item->flags & ~menu_state_mask) | (MEM32(info + 12) & menu_state_mask);
    if (mask & menu_info_id) item->id = MEM32(info + 16);
    if (mask & menu_info_checkmarks) {
        item->checked = MEM32(info + 24);
        item->unchecked = MEM32(info + 28);
    }
    if (mask & menu_info_data) item->data = MEM32(info + 32);
    if (mask & menu_info_bitmap) item->bitmap = MEM32(info + 44);
    return 1;
}

static void u_SetMenuItemInfoA(void) {
    const uint32_t info = A32(3);
    if (!menu_info_valid(info)) RET(0, 4);
    mitem *item = menu_info_entry();
    RET(item && menu_update_info(item, info), 4);
}

static menu_t *menu_command_position(menu_t *menu, uint32_t command, uint32_t *position, unsigned depth) {
    if (depth > 32) return NULL;
    for (int i = 0; i < menu->n; i++) {
        menu_t *child = MENU(menu->it[i].sub);
        if (child) {
            menu_t *owner = menu_command_position(child, command, position, depth + 1);
            if (owner) return owner;
        } else if (menu->it[i].id == command) {
            *position = i;
            return menu;
        }
    }
    return NULL;
}

static void u_InsertMenuItemA(void) {
    const uint32_t info = A32(3);
    if (!menu_info_valid(info)) RET(0, 4);
    menu_t *menu = MENU(A32(0));
    if (!menu) { hle_set_last_error(1401); RET(0, 4); }
    uint32_t position = A32(1);
    if (!A32(2)) {
        menu_t *owner = menu_command_position(menu, position, &position, 0);
        if (owner) menu = owner;
        else position = menu->n;
    }
    if (position > (uint32_t)menu->n) position = menu->n;
    if ((size_t)menu->n == sizeof menu->it / sizeof menu->it[0]) {
        hle_set_last_error(8);
        RET(0, 4);
    }
    mitem item = {0};
    if (!menu_update_info(&item, info)) RET(0, 4);
    memmove(&menu->it[position + 1], &menu->it[position], (menu->n - position) * sizeof item);
    menu->it[position] = item;
    menu->n++;
    RET(1, 4);
}
