/* The stock Catz 4 Go To builder gives each owner-drawn item the index of its
 * display string in the menu owner's original table. Read it when the builder
 * creates or updates the item, while ESI still holds that original owner. */
static void catz4_copy_owner_label(mitem *item) {
    const uint32_t owner = g_esi;
    if (g_cur_func != 0x00478db0u || !(item->flags & menu_type_owner_draw) || !menu_guest_range(owner, 0x74)) return;
    const uint32_t menu = A32(0);
    if (MEM32(owner + 0x5c) != menu && MEM32(owner + 0x64) != menu) return;

    const uint32_t index = item->data;
    const uint32_t strings = MEM32(owner + 0x6c), count = MEM32(owner + 0x70);
    if (index >= count || index >= 128 || !menu_guest_range(strings, (index + 1) * 4)) return;
    const uint32_t text = MEM32(strings + index * 4);
    if (!menu_guest_range(text, 1)) return;

    size_t available = emscripten_get_heap_size() - text;
    if (available > sizeof item->popup_label - 1) available = sizeof item->popup_label - 1;
    const char *label = hle_ptr(text);
    const size_t length = strnlen(label, available);
    if (!length) return;
    memcpy(item->popup_label, label, length);
    item->popup_label[length] = '\0';
}
