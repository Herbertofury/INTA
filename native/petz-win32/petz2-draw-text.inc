static void measure_popup_text(uint32_t dc, const char *text, size_t length, int32_t size[2]) {
    const uint32_t arguments[] = {dc, hle_va(text), (uint32_t)length, hle_va(size)};
    hle_call_guest(hle_resolve("GetTextExtentPoint32A"), 4, arguments);
}

void petz2_draw_text(void) {
    enum {
        align_center = 1, align_right = 2, align_middle = 4, align_bottom = 8,
        word_break = 0x10, single_line = 0x20, no_clip = 0x100,
        measure_only = 0x400, no_prefix = 0x800,
    };
    const uint32_t dc_handle = A32(0), rect = A32(3), format = A32(4);
    const char *source = ASTR(1);
    if (!source || !rect) RET(0, 5);
    const int32_t requested = (int32_t)A32(2);
    char buffer[1024];
    size_t count = requested >= 0 && requested < sizeof buffer ? (size_t)requested : sizeof buffer - 1;
    size_t length = 0;
    for (size_t i = 0; i < count && source[i]; i++) {
        char next = source[i];
        if (next == '&' && !(format & no_prefix) && i + 1 < count) {
            if (source[i + 1] != '&') continue;
            i++;
        }
        if (next == '\r') continue;
        if ((format & single_line) && next == '\n') next = ' ';
        buffer[length++] = next;
    }
    if (!length) RET(0, 5);
    buffer[length] = '\0';

    dc_t *dc = DC(dc_handle);
    if (!dc) RET(0, 5);
    const int left = (int32_t)MEM32(rect), top = (int32_t)MEM32(rect + 4);
    const int right = (int32_t)MEM32(rect + 8), bottom = (int32_t)MEM32(rect + 12);
    const int clipping = dc->clip;
    const int clip_left = dc->cl, clip_top = dc->ct, clip_right = dc->cr, clip_bottom = dc->cb;
    if (!(format & (measure_only | no_clip))) {
        const int x = dc->vox - dc->wox, y = dc->voy - dc->woy;
        dc->clip = 1;
        dc->cl = clipping && clip_left > x + left ? clip_left : x + left;
        dc->ct = clipping && clip_top > y + top ? clip_top : y + top;
        dc->cr = clipping && clip_right < x + right ? clip_right : x + right;
        dc->cb = clipping && clip_bottom < y + bottom ? clip_bottom : y + bottom;
    }

    int drawn_height = 0, widest = 0;
    for (const char *line = buffer; *line;) {
        const char *end = strchr(line, '\n');
        if (!end) end = buffer + length;
        const char *next = *end ? end + 1 : end;
        int32_t size[2] = {0, 0};
        measure_popup_text(dc_handle, line, end - line, size);
        if ((format & word_break) && !(format & single_line) && right > left) {
            while (size[0] > right - left && end > line) {
                const char *word = end;
                while (word > line && word[-1] != ' ' && word[-1] != '\t') word--;
                if (word == line) break;
                next = word;
                end = word - 1;
                measure_popup_text(dc_handle, line, end - line, size);
            }
        }
        if (size[0] > widest) widest = size[0];
        if (!(format & measure_only) && end > line) {
            int x = left, y = top + drawn_height;
            if (format & align_center) x += (right - left - size[0]) / 2;
            else if (format & align_right) x = right - size[0];
            if ((format & single_line) && (format & align_middle)) y += (bottom - top - size[1]) / 2;
            else if ((format & single_line) && (format & align_bottom)) y = bottom - size[1];
            const uint32_t arguments[] = {dc_handle, (uint32_t)x, (uint32_t)y, hle_va(line), (uint32_t)(end - line)};
            hle_call_guest(hle_resolve("TextOutA"), 5, arguments);
        }
        drawn_height += size[1];
        line = next;
    }
    dc->clip = clipping;
    dc->cl = clip_left;
    dc->ct = clip_top;
    dc->cr = clip_right;
    dc->cb = clip_bottom;
    if (format & measure_only) {
        MEM32(rect + 8) = left + widest;
        MEM32(rect + 12) = top + drawn_height;
    } else if (dc->win) {
        hle_gdi_window_touched();
    }
    RET(drawn_height, 5);
}
