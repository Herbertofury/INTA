#ifndef INTA_PETZ5_DESKTOP_CAPTURE_H
#define INTA_PETZ5_DESKTOP_CAPTURE_H

#if defined(__EMSCRIPTEN__)
#include <stdatomic.h>
#include <stdlib.h>
#include <string.h>

static atomic_int inta_petz5_browser_backdrop;

static int inta_petz5_capture_browser_desktop(X86 *c) {
    // The saved return address belongs to Area_Fullscreen::RealGoToArea.
    if (rd32(c->r[4] + 20u) != 0x004b2304u) return 0;
    const char *enabled = getenv("RECOMP_PETZ5_DESKTOP_ALPHA");
    if (!enabled || strcmp(enabled, "1") != 0) return 0;

    const uint32_t port = rd32(c->r[4]);
    const uint32_t rect = rd32(c->r[4] + 8u);
    if (!port || !rect) return 0;
    const uint32_t table = rd32(port);
    const uint32_t fill_rect = table ? rd32(table + 0x18u) : 0;
    if (fill_rect != 0x0043f230u) return 0;

    // Replace the desktop screenshot with a backdrop drawn by the original
    // save port. Its high-color conversion emits a red matte in Fullscreen.
    c->r[4] += 16u; // The four arguments XCopyBits would have consumed.
    c->r[1] = port;
    c->r[4] -= 4u;
    wr32(c->r[4], 0x00ff00ffu);
    c->r[4] -= 4u;
    wr32(c->r[4], rect);
    c->r[4] -= 4u;
    wr32(c->r[4], 0x0048df37u);
    recomp_call(c, fill_rect);
    atomic_store(&inta_petz5_browser_backdrop, 1);
    return 1;
}

int inta_petz5_browser_desktop_active(void) {
    if (!atomic_load(&inta_petz5_browser_backdrop)) return 0;
    const uint32_t area = rd32(0x0066a820u); // Oberon.currentArea
    return area && rd32(area) == 0x005b7b10u; // Area_Fullscreen
}
#else
static int inta_petz5_capture_browser_desktop(X86 *c) {
    (void)c;
    return 0;
}
#endif

#endif
