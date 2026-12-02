#include <SDL2/SDL.h>
#include <emscripten.h>

static void u_GetMenuStringA(void) {
    const mitem *item = menu_find(MENU(A32(0)), A32(1), A32(4));
    const uint32_t buffer = A32(2);
    const int32_t capacity = (int32_t)A32(3);
    const size_t length = item ? strlen(item->text) : 0;
    if (!buffer) RET(length, 5);
    if (capacity <= 0) RET(0, 5);
    const size_t copied = length < (size_t)(capacity - 1) ? length : (size_t)(capacity - 1);
    if (!menu_guest_range(buffer, copied + 1)) { hle_set_last_error(87); RET(0, 5); }
    char *output = hle_ptr(buffer);
    if (copied) memcpy(output, item->text, copied);
    output[copied] = '\0';
    RET(copied, 5);
}

static void u_SetMenuItemBitmaps(void) {
    mitem *item = menu_find(MENU(A32(0)), A32(1), A32(2));
    if (!item) RET(0, 5);
    item->unchecked = A32(3);
    item->checked = A32(4);
    RET(1, 5);
}

enum { popup_item_limit = 64, popup_depth_limit = 8 };

typedef struct {
    hle_menu_item_t items[popup_item_limit];
    char labels[popup_item_limit][sizeof((mitem *)0)->text];
    int used;
} PetzPopup;

static hle_menu_item_t *popup_items(PetzPopup *popup, const menu_t *menu, int depth) {
    if (!menu || menu->n > popup_item_limit - popup->used || depth >= popup_depth_limit) return NULL;
    const int first = popup->used;
    popup->used += menu->n;
    hle_menu_item_t *items = &popup->items[first];
    for (int i = 0; i < menu->n; i++) {
        const mitem *item = &menu->it[i];
        if (item->flags & MF_SEPARATOR) continue;
        char *label = popup->labels[first + i];
        for (size_t j = 0; j < sizeof item->text - 1 && item->text[j]; j++) {
            const unsigned char character = item->text[j];
            label[j] = character < ' ' ? ' ' : (char)character;
        }
        items[i].label = label;
        items[i].checked = (item->flags & MF_CHECKED) != 0;
        if (item->flags & (MF_GRAYED | MF_DISABLED)) continue;
        if (item->sub) {
            const menu_t *submenu = MENU(item->sub);
            items[i].sub = popup_items(popup, submenu, depth + 1);
            if (items[i].sub) items[i].nsub = submenu->n;
        } else {
            items[i].id = (int)item->id;
        }
    }
    return items;
}

static int popup_selection;

static void choose_popup_item(int command) {
    popup_selection = command;
}

static void u_TrackPopupMenu(void) {
    enum { tpm_nonotify = 0x0080, tpm_returncmd = 0x0100 };
    const uint32_t handle = A32(0), flags = A32(1), owner = A32(5);
    const menu_t *menu = MENU(handle);
    if (!menu || !menu->n || !W(owner) || hle_screen_menu_open()) RET(0, 7);
    PetzPopup popup = {0};
    const hle_menu_item_t *items = popup_items(&popup, menu, 0);
    if (!items) RET(0, 7);

    popup_selection = 0;
    MAIN_THREAD_ASYNC_EM_ASM({
        Module.petz2PopupPosition?.($0, $1, $2);
    }, (int32_t)A32(2), (int32_t)A32(3), flags);
    hle_screen_menu(items, menu->n, choose_popup_item);
    while (hle_screen_menu_open()) {
        hle_screen_pump();
        SDL_Delay(10);
    }
    const uint32_t command = (uint32_t)popup_selection;
    const mitem *selected = command ? menu_find(MENU(handle), command, 0) : NULL;
    if (!selected || selected->flags & (MF_GRAYED | MF_DISABLED | MF_SEPARATOR)) RET(0, 7);
    if (flags & tpm_returncmd) RET(command, 7);
    if (!(flags & tpm_nonotify)) hle_post_message(owner, WM_COMMAND, command & 0xffffu, 0);
    RET(1, 7);
}
