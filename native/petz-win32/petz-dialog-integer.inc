static void get_dialog_integer(void) {
    const uint32_t child = hle_dialog_item(A32(0), A32(1));
    const uint32_t translated = A32(2);
    if (translated) MEM32(translated) = 0;
    if (!child) RET(0, 4);
    const uint32_t scratch = hle_scratch_mark();
    const uint32_t buffer = hle_scratch(64);
    MEM8(buffer) = 0;
    hle_send(child, 0x000d, 64, buffer); /* WM_GETTEXT */
    const unsigned char *text = hle_ptr(buffer);
    while (isspace(*text)) text++;
    const int negative = A32(3) && *text == '-';
    if (negative) text++;
    uint64_t value = 0;
    const uint64_t maximum = A32(3) ? (uint64_t)INT32_MAX + negative : UINT32_MAX;
    const int valid = isdigit(*text);
    while (isdigit(*text) && value <= maximum) value = value * 10 + (*text++ - '0');
    hle_scratch_release(scratch);
    if (!valid || value > maximum) RET(0, 4);
    if (translated) MEM32(translated) = 1;
    RET(negative ? 0u - (uint32_t)value : (uint32_t)value, 4);
}

static void set_dialog_integer(void) {
    const uint32_t child = hle_dialog_item(A32(0), A32(1));
    if (!child) RET(0, 4);
    char text[16];
    if (A32(3)) snprintf(text, sizeof text, "%d", (int32_t)A32(2));
    else snprintf(text, sizeof text, "%u", A32(2));
    const uint32_t scratch = hle_scratch_mark();
    const uint32_t buffer = hle_scratch_copy(text, strlen(text) + 1);
    const uint32_t result = hle_send(child, 0x000c, 0, buffer); /* WM_SETTEXT */
    hle_scratch_release(scratch);
    RET(result, 4);
}
