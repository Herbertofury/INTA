/* DrawStateA bitmap modes used by the original Catz 4 carrying-case menu. */
static void g_DrawStateA(void) {
    enum { dst_bitmap = 4, dss_disabled = 0x20 };
    const uint32_t flags = A32(9);
    if (flags != dst_bitmap && flags != (dst_bitmap | dss_disabled)) RET(0, 10);

    dc_t *destination = DC(A32(0));
    const gobj_t *bitmap = GOBJ(A32(3));
    if (!destination || !destination->px || !bitmap || bitmap->type != GO_BITMAP || !bitmap->px) RET(0, 10);

    dc_t source = { .px = bitmap->px, .w = bitmap->w, .h = bitmap->h, .pitch = bitmap->pitch,
                    .bpp = bitmap->bpp, .ctab = bitmap->pal, .is555 = bitmap->is555 };
    if (source.bpp != 8 && source.bpp != 16 && source.bpp != 32) RET(0, 10);
    const int width = A32(7) ? (int32_t)A32(7) : source.w;
    const int height = A32(8) ? (int32_t)A32(8) : source.h;
    if (width <= 0 || height <= 0) RET(0, 10);

    const int64_t x = (int64_t)(int32_t)A32(5) + destination->vox - destination->wox;
    const int64_t y = (int64_t)(int32_t)A32(6) + destination->voy - destination->woy;
    if (x + width < 0 || y + height < 0 || x >= destination->w || y >= destination->h) RET(1, 10);
    const int draw_width = width < source.w ? width : source.w;
    const int draw_height = height < source.h ? height : source.h;
    if (flags == dst_bitmap) {
        blt(destination, (int)x, (int)y, draw_width, draw_height, &source, 0, 0, draw_width, draw_height);
        RET(1, 10);
    }

    // Convert the bitmap to a white-background mask, then emboss with the classic system colors.
    const uint32_t colors[] = { 0x808080u, 0xffffffu };
    for (int offset = 1; offset >= 0; offset--) {
        const uint32_t value = from_rgb(destination, colors[offset]);
        for (int row = 0; row < draw_height; row++) {
            const int64_t top = y + row + offset;
            if (top < 0 || top >= destination->h) continue;
            for (int col = 0; col < draw_width; col++) {
                const int64_t left = x + col + offset;
                if (left < 0 || left >= destination->w) continue;
                if (to_rgb(&source, get(&source, col, row)) != 0xffffffu)
                    put(destination, (int)left, (int)top, value);
            }
        }
    }
    if (destination->win) hle_gdi_window_touched();
    RET(1, 10);
}
