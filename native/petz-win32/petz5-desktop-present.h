#ifndef INTA_PETZ5_DESKTOP_PRESENT_H
#define INTA_PETZ5_DESKTOP_PRESENT_H

#include <algorithm>
#include <cstddef>
#include <cstdint>
#include <emscripten.h>

extern "C" int inta_petz5_browser_desktop_active(void);

static uint32_t inta_petz5_desktop_matte(const uint32_t *pixels, size_t count) {
    // The original entry fade changes the matte's red channel. Sample the
    // frame so a pet, toy, or native menu can cover a corner without hiding it.
    unsigned counts[256]{};
    unsigned red = 0;
    const size_t step = std::max<size_t>(1, count / 512);
    for (size_t i = 0; i < count; i += step) {
        const uint32_t color = pixels[i] & 0xffffffu;
        const unsigned sample = color >> 16;
        if (sample && !(color & 0xffffu) && ++counts[sample] > counts[red]) red = sample;
    }
    return counts[red] > 160 ? red << 16 : 0;
}

static void inta_petz5_present_desktop(const uint8_t *frame, int width, int height, int active) {
    MAIN_THREAD_EM_ASM({
        const base = Module['canvas'];
        if (!base) return;
        let overlay = Module['intaPetz5DesktopCanvas'];
        if (!$3) {
            if (overlay) {
                overlay.hidden = true;
                overlay.style.display = 'none';
                base.style.opacity = overlay.dataset.baseOpacity;
            }
            return;
        }
        if (!overlay) {
            overlay = document.createElement('canvas');
            overlay.id = 'petz-native-desktop-alpha';
            overlay.setAttribute('aria-hidden', 'true');
            overlay.dataset.baseOpacity = base.style.opacity;
            Object.assign(overlay.style, {
                position:'absolute', inset:'0', width:'100%', height:'100%',
                objectFit:'contain', pointerEvents:'none', background:'transparent'
            });
            base.insertAdjacentElement('afterend', overlay);
            Module['intaPetz5DesktopCanvas'] = overlay;
        }
        if (overlay.width !== $1 || overlay.height !== $2) {
            overlay.width = $1;
            overlay.height = $2;
        }
        base.style.opacity = '0';
        overlay.hidden = false;
        overlay.style.display = 'block';
        const bytes = new Uint8ClampedArray(HEAPU8.buffer, $0, $1 * $2 * 4).slice();
        overlay.getContext('2d').putImageData(new ImageData(bytes, $1, $2), 0, 0);
    }, frame, width, height, active);
}

#endif
