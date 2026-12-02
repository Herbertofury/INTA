/* Private Win16 browser host for the original Oddballz AOT translation. */
#define seg001_0000 seg001_3BF6
#define inta_catz_load_dll unused_catz_loader
#define inta_catz_post_input unused_catz_input
#define recomp_module_of_hinst recomp_exact_module_of_hinst
#define KERNEL_LOADLIBRARY load_flat_library
#define KERNEL_FINDRESOURCE find_win16_resource
#define recomp_fn_hit trace_catz_function
#define GDI_DELETEOBJECT delete_win16_object
#include "../petz-catz/browser-libmain.c"
#undef GDI_DELETEOBJECT
#undef recomp_fn_hit
#undef KERNEL_FINDRESOURCE
#undef KERNEL_LOADLIBRARY
#undef recomp_module_of_hinst
#undef inta_catz_load_dll
#undef inta_catz_post_input
#undef seg001_0000
#include "wave-output.h"
#include "wave-riff.h"

const RecompGame recomp_game = {
    .title = "Oddballz",
    .guest_dir = "C:\\ODDBALLZ",
    .ini_fallbacks = {"ODDBALLZ.INI", NULL},
    .ini_defaults = {"Playpen Bitmap", "PLAIN.BMP", NULL},
    .path_anchor = "eggz",
    .resource_tags = 1,
    .resource_fallback = 0
};

static int input_window_origin(uint16_t handle, int *x, int *y) {
    *x = *y = 0;
    for (uint16_t depth = 0; handle && handle <= window_count && depth < window_count; depth++) {
        const Window *window = &windows[handle - 1];
        if (!window->window_class || !window->visible) return 0;
        *x += window->x;
        *y += window->y;
        if (!(window->style & 0x40000000u)) return 1; /* WS_CHILD */
        handle = window->parent;
    }
    return 0;
}

void inta_catz_post_input(uint16_t message, uint16_t keys, uint32_t point) {
    if (!loaded || !application_window) return;
    if (message == 0x001c) {
        enqueue_message(application_window, message, keys != 0, 0);
        return;
    }
    if (message >= 0x0100 && message <= 0x0102) {
        enqueue_message(application_window, message, keys, point);
        return;
    }
    if (message < 0x0200 || message > 0x0205) return;
    pointer_x = (int16_t)point;
    pointer_y = (int16_t)(point >> 16);
    if (swapped_buttons) {
        if (message >= 0x0201 && message <= 0x0202) message += 3;
        else if (message >= 0x0204 && message <= 0x0205) message -= 3;
        keys = (keys & ~3u) | ((keys & 1u) << 1) | ((keys & 2u) >> 1);
    }
    inta_catz_set_key(1, keys & 1);
    inta_catz_set_key(2, keys & 2);
    inta_catz_set_key(4, keys & 16);

    int x, y;
    uint16_t destination = capture_window;
    if (!input_window_origin(destination, &x, &y)) {
        destination = 0;
        for (uint16_t handle = window_count; handle > 0; handle--) {
            if (!input_window_origin(handle, &x, &y)) continue;
            const Window *window = &windows[handle - 1];
            if ((window->style & 0x08000000u) || pointer_x < x || pointer_y < y ||
                pointer_x >= x + window->width || pointer_y >= y + window->height) continue;
            destination = handle;
            break;
        }
    }
    if (!destination) return;
    uint32_t client_point = (uint16_t)(pointer_x - x) | ((uint32_t)(uint16_t)(pointer_y - y) << 16);
    enqueue_message(destination, message, keys, client_point);
}

void recomp_fn_hit(const char *name) {
    if (strcmp(name, "seg072_12E1") || !trace_cpu) return;
    CPU *cpu = trace_cpu;
    const unsigned first = g_fn_ring_pos > 25 ? g_fn_ring_pos - 25 : 0;
    char resource[128];
    guest_string(cpu, RECOMP_AUTO_DATA_SEG, 0x211E, resource, sizeof resource);
    fprintf(stderr, "Oddballz original throw %u (%s) at %04X:%04X:",
            mem_read16(cpu, RECOMP_AUTO_DATA_SEG, 0x211C), resource,
            mem_read16(cpu, cpu->ss, cpu->sp + 2), mem_read16(cpu, cpu->ss, cpu->sp));
    for (unsigned i = first; i < g_fn_ring_pos; i++)
        fprintf(stderr, " %s", g_fn_ring[i & (RECOMP_FN_RING_SIZE - 1)]);
    fputc('\n', stderr);
}

const RecompModule *recomp_module_of_hinst(uint16_t handle) {
    return recomp_exact_module_of_hinst(recomp_hinst_unalias(handle));
}

static void initialize_stock_palette(void) {
    uint16_t handle = 0;
    for (unsigned i = 0; i < RECOMP_NUM_MODULES; i++) {
        if (!strcmp(RECOMP_MODULES[i].file, "ODDZREZ.DLL")) {
            handle = RECOMP_MODULES[i].dgroup;
            break;
        }
    }
    const uint16_t resource = ne_find_resource(handle, -1, "OUT", -1, "PAL");
    uint32_t length = 0;
    const uint8_t *bytes = ne_resource_bytes(resource, &length);
    if (!bytes) return;

    /* OUT/PAL is source text containing a LOGPALETTE header followed by the
       original 256 RGB/flags entries. Seed the browser's Win16 system palette. */
    uint8_t colors[256][3];
    unsigned rows = 0;
    for (uint32_t i = 0; i + 13 <= length && rows <= 256; i++) {
        if (bytes[i] != '\'' || bytes[i + 12] != '\'') continue;
        char row[12];
        memcpy(row, bytes + i + 1, sizeof row - 1);
        row[sizeof row - 1] = 0;
        unsigned r, g, b, flags;
        if (sscanf(row, "%2x %2x %2x %2x", &r, &g, &b, &flags) != 4) return;
        if (!rows && (r != 0 || g != 3)) return;
        if (rows) {
            colors[rows - 1][0] = (uint8_t)r;
            colors[rows - 1][1] = (uint8_t)g;
            colors[rows - 1][2] = (uint8_t)b;
        }
        rows++;
        i += 12;
    }
    if (rows == 257) {
        memcpy(active_colors, colors, sizeof colors);
        colors_ready = 1;
    }
}

void KERNEL_LOADLIBRARY(CPU *cpu) {
    char name[256], path[320];
    guest_string(cpu, argument(cpu, 2), argument(cpu, 0), name, sizeof name);
    const char *extension = strrchr(name, '.');
    if (!extension || (strcasecmp(extension, ".ODD") && strcasecmp(extension, ".ODX"))) {
        load_flat_library(cpu);
        return;
    }
    char guest[sizeof name];
    memcpy(guest, name, strlen(name) + 1);
    cpu->ax = map_game_path(guest, path, sizeof path) ? ne_loadlib(name, path) : 0;
    cpu->sp += 8;
}

void KERNEL_FINDRESOURCE(CPU *cpu) {
    const uint16_t name_segment = argument(cpu, 6), name_offset = argument(cpu, 4);
    const uint16_t handle = argument(cpu, 8), type_offset = argument(cpu, 0);
    const uint16_t type_segment = argument(cpu, 2);
    find_win16_resource(cpu);
    const RecompModule *module = recomp_module_of_hinst(handle);
    if (cpu->ax || name_segment || !type_segment || module != &RECOMP_MODULES[RECOMP_NUM_MODULES - 1]) return;
    char type[48];
    guest_string(cpu, type_segment, type_offset, type, sizeof type);
    /* The stock WAD stores its STBL resources under an integer NE type
       without a name table. Keep the requested ID and the original bank. */
    if (!strcasecmp(type, "STBL")) {
        cpu->ax = ne_find_resource(handle, 0x7F02, NULL, name_offset, NULL);
        /* The later retail WAD omits this table. The earlier original
           compilation disc carries it and the three matching stock tables. */
        if (!cpu->ax && name_offset == 1000) {
            const uint16_t donor = ne_loadlib("ODDZDEMO.WAD", "/game/ODDZDEMO.WAD");
            if (donor) cpu->ax = ne_find_resource(donor, 0x7F02, NULL, name_offset, NULL);
        }
    }
    if (!cpu->ax) fprintf(stderr, "Oddballz WAD type=%s id=%u resource miss\n", type, name_offset);
}

void KERNEL_ACCESSRESOURCE(CPU *cpu) {
    char path[512];
    uint32_t offset;
    cpu->ax = UINT16_MAX;
    FILE *file = ne_resource_file(argument(cpu, 0), path, sizeof path, &offset) ? fopen(path, "rb") : NULL;
    if (file) {
        if (!fseek(file, (long)offset, SEEK_SET)) {
            for (uint16_t i = 0; i < sizeof dos_handles / sizeof dos_handles[0]; i++) {
                if (dos_handles[i]) continue;
                dos_handles[i] = file;
                cpu->ax = i + 5;
                break;
            }
        }
        if (cpu->ax == UINT16_MAX) fclose(file);
    }
    cpu->sp += 8;
}

void KERNEL__HREAD(CPU *cpu) {
    const uint16_t segment = argument(cpu, 6), offset = argument(cpu, 4);
    const uint32_t size = long_argument(cpu, 0), destination = cpu->sel_base[segment] + offset;
    FILE *file = file_handle(argument(cpu, 8));
    uint32_t read = UINT32_MAX;
    if (file && segment && destination <= cpu->mem_size && size <= cpu->mem_size - destination) {
        const size_t actual = fread(cpu->mem + destination, 1, size, file);
        if (!ferror(file)) read = (uint32_t)actual;
    }
    cpu->dx = (uint16_t)(read >> 16);
    cpu->ax = (uint16_t)read;
    cpu->sp += 14;
}

void KERNEL_HMEMCPY(CPU *cpu) {
    const uint32_t size = long_argument(cpu, 0);
    const uint16_t source_segment = argument(cpu, 6), destination_segment = argument(cpu, 10);
    const uint32_t source = cpu->sel_base[source_segment] + argument(cpu, 4);
    const uint32_t destination = cpu->sel_base[destination_segment] + argument(cpu, 8);
    if (source_segment && destination_segment &&
        source <= cpu->mem_size && size <= cpu->mem_size - source &&
        destination <= cpu->mem_size && size <= cpu->mem_size - destination)
        memmove(cpu->mem + destination, cpu->mem + source, size);
    cpu->sp += 16;
}

void KERNEL_LSTRLEN(CPU *cpu) {
    const uint16_t segment = argument(cpu, 2), offset = argument(cpu, 0);
    uint16_t length = 0;
    if (segment)
        while (length < UINT16_MAX && mem_read8(cpu, segment, (uint16_t)(offset + length))) length++;
    cpu->ax = length;
    cpu->sp += 8;
}

void KERNEL_LSTRCPY(CPU *cpu) {
    const uint16_t from_segment = argument(cpu, 2), from_offset = argument(cpu, 0);
    const uint16_t to_segment = argument(cpu, 6), to_offset = argument(cpu, 4);
    cpu->ax = cpu->dx = 0;
    if (from_segment && to_segment) {
        for (unsigned i = 0; i <= UINT16_MAX; i++) {
            const uint8_t character = mem_read8(cpu, from_segment, (uint16_t)(from_offset + i));
            mem_write8(cpu, to_segment, (uint16_t)(to_offset + i), character);
            if (!character) break;
        }
        cpu->dx = to_segment;
        cpu->ax = to_offset;
    }
    cpu->sp += 12;
}

static uint16_t a16(CPU *cpu, uint16_t index) { return argument(cpu, index); }
#define read_asciiz guest_string
#define ret(cpu, purge) ((cpu)->sp += 4 + (purge))
#define IMPL_LOG(...) ((void)0)
#include "win16-format.inc"
/* The browser maps every module's DGROUP directly to its original selector. */
#define recomp_dgroup_of_seg(selector) (selector)
#include "win16-local-heap.inc"
#undef recomp_dgroup_of_seg
#undef IMPL_LOG
#undef ret
#undef read_asciiz

void KERNEL_GETDOSENVIRONMENT(CPU *cpu) {
    static uint16_t environment;
    if (!environment) {
        environment = inta_alloc_bitmap(cpu, 16);
        if (environment) mem_write16(cpu, environment, 0, 0);
    }
    cpu->dx = environment;
    cpu->ax = 0;
    cpu->sp += 4;
}

void KERNEL_GETMODULEHANDLE(CPU *cpu) {
    const uint16_t selector = argument(cpu, 2), offset = argument(cpu, 0);
    uint16_t handle = offset;
    if (selector) {
        char name[64];
        guest_string(cpu, selector, offset, name, sizeof name);
        const char *base = strrchr(name, '\\');
        base = base ? base + 1 : name;
        const size_t length = strcspn(base, ".");
        handle = 0;
        for (unsigned i = 0; i < RECOMP_NUM_MODULES; i++) {
            const RecompModule *module = &RECOMP_MODULES[i];
            if ((!strncasecmp(base, module->file, length) && module->file[length] == '.') ||
                (!strncasecmp(base, module->name, length) && !module->name[length])) {
                handle = recomp_hinst_alias(module->dgroup);
                break;
            }
        }
        if (!handle && !strcasecmp(base, "KERNEL")) handle = 0x00F1;
        if (!handle && !strcasecmp(base, "USER")) handle = 0x00F2;
        if (!handle && !strcasecmp(base, "GDI")) handle = 0x00F3;
    }
    cpu->ax = handle;
    cpu->sp += 8;
}

void KERNEL_SETERRORMODE(CPU *cpu) {
    static uint16_t mode;
    cpu->ax = mode;
    mode = argument(cpu, 0);
    cpu->sp += 6;
}

void USER_FINDWINDOW(CPU *cpu) {
    const uint16_t class_segment = argument(cpu, 6), class_offset = argument(cpu, 4);
    const uint16_t title_segment = argument(cpu, 2);
    char class_name[64] = "", title[128] = "";
    if (class_segment) guest_string(cpu, class_segment, class_offset, class_name, sizeof class_name);
    if (title_segment) guest_string(cpu, title_segment, argument(cpu, 0), title, sizeof title);
    cpu->ax = 0;
    for (uint16_t index = 0; index < window_count; index++) {
        const Window *window = &windows[index];
        if (!window->window_class || (window->style & 0x40000000u)) continue;
        if (class_segment && strcasecmp(class_name, window->window_class->name)) continue;
        if (!class_segment && class_offset &&
            (class_offset < 0xC001 || class_offset >= 0xC001 + class_count ||
             window->window_class != &window_classes[class_offset - 0xC001])) continue;
        if (title_segment && strcasecmp(title, window->title)) continue;
        cpu->ax = index + 1;
        break;
    }
    cpu->sp += 12;
}

enum { ODDBALLZ_MENU_BASE = 0x1D00 };
static uint16_t loaded_menu_resources[64];

void USER_LOADMENU(CPU *cpu) {
    load_graphic(cpu, 4, 4); /* Win16 RT_MENU */
    const uint16_t resource = cpu->ax;
    cpu->ax = 0;
    if (!resource) return;
    for (uint16_t index = 0; index < sizeof loaded_menu_resources / sizeof loaded_menu_resources[0]; index++) {
        if (loaded_menu_resources[index]) continue;
        loaded_menu_resources[index] = resource;
        cpu->ax = ODDBALLZ_MENU_BASE + index;
        break;
    }
}

void USER_DESTROYMENU(CPU *cpu) {
    const uint16_t handle = argument(cpu, 0);
    const unsigned index = (unsigned)handle - ODDBALLZ_MENU_BASE;
    cpu->ax = index < sizeof loaded_menu_resources / sizeof loaded_menu_resources[0] && loaded_menu_resources[index];
    if (cpu->ax) loaded_menu_resources[index] = 0;
    cpu->sp += 6;
}

void USER_WINHELP(CPU *cpu) {
    enum { HELP_QUIT = 0x0002 };
    /* The browser has no open WinHelp session to close. */
    cpu->ax = argument(cpu, 4) == HELP_QUIT;
    cpu->sp += 16;
}

void USER_GETCLASSNAME(CPU *cpu) {
    const uint16_t handle = argument(cpu, 6), size = argument(cpu, 0), segment = argument(cpu, 4);
    cpu->ax = 0;
    if (segment && handle && handle <= window_count) {
        const WindowClass *window_class = windows[handle - 1].window_class;
        const char *name = window_class && window_class->name[0] ? window_class->name : "#32770";
        cpu->ax = copy_guest_string(cpu, name, segment, argument(cpu, 2), size);
    }
    cpu->sp += 12;
}

void USER_ISWINDOWVISIBLE(CPU *cpu) {
    uint16_t handle = argument(cpu, 0);
    cpu->ax = 0;
    for (uint16_t depth = 0; handle && handle <= window_count && depth < window_count; depth++) {
        const Window *window = &windows[handle - 1];
        if (!window->visible) break;
        handle = window->parent;
        if (!handle) cpu->ax = 1;
    }
    cpu->sp += 6;
}

void USER_ISZOOMED(CPU *cpu) {
    const uint16_t handle = argument(cpu, 0);
    const uint32_t maximized = 0x01000000u; /* WS_MAXIMIZE */
    cpu->ax = handle && handle <= window_count && (windows[handle - 1].style & maximized);
    cpu->sp += 6;
}

void USER_ENUMTASKWINDOWS(CPU *cpu) {
    const uint16_t task = argument(cpu, 8);
    if (task == 0x00FF && argument(cpu, 6)) {
        USER_ENUMWINDOWS(cpu);
        cpu->sp += 2;
        return;
    }
    cpu->ax = 0;
    cpu->sp += 14;
}

EM_JS(void, set_oddballz_control_enabled, (uint16_t dialog, uint16_t id, int enabled), {
    Module.onControlEnabled?.(dialog, id, Boolean(enabled));
});

void USER_ENABLEWINDOW(CPU *cpu) {
    const uint16_t handle = argument(cpu, 2);
    const int enable = argument(cpu, 0) != 0;
    const uint32_t disabled = 0x08000000u;
    DialogControl *item = control_for_handle(handle);
    uint32_t *style = item ? &item->style :
        handle && handle <= window_count ? &windows[handle - 1].style : NULL;
    cpu->ax = style && (*style & disabled) != 0;
    if (style) {
        if (enable) *style &= ~disabled;
        else *style |= disabled;
        if (item) set_oddballz_control_enabled(((handle >> 8) & 0x7F) + 1, item->id, enable);
    }
    cpu->sp += 8;
}

int inta_oddballz_dialog_click(uint16_t handle, uint16_t command) {
    const DialogControl *item = control_for(handle, command);
    if (!item || (item->style & 0x08000000u)) return 0;
    return enqueue_message(handle, 0x0111, command, control_handle(handle, item));
}

enum { ODDBALLZ_FONT_BASE = 0x1201 };
typedef struct {
    int16_t height, width, weight;
    uint8_t italic, underline, strikeout, pitch, charset;
    char face[32];
    int allocated;
} OddballzFont;
static OddballzFont guest_fonts[32];

static OddballzFont *guest_font(uint16_t handle) {
    const unsigned index = (unsigned)handle - ODDBALLZ_FONT_BASE;
    return index < sizeof guest_fonts / sizeof guest_fonts[0] && guest_fonts[index].allocated
        ? &guest_fonts[index] : NULL;
}

void GDI_CREATEFONT(CPU *cpu) {
    cpu->ax = 0;
    for (unsigned index = 0; index < sizeof guest_fonts / sizeof guest_fonts[0]; index++) {
        OddballzFont *font = &guest_fonts[index];
        if (font->allocated) continue;
        *font = (OddballzFont){
            .height = (int16_t)argument(cpu, 28), .width = (int16_t)argument(cpu, 26),
            .weight = (int16_t)argument(cpu, 20), .italic = argument(cpu, 18) != 0,
            .underline = argument(cpu, 16) != 0, .strikeout = argument(cpu, 14) != 0,
            .charset = (uint8_t)argument(cpu, 12), .pitch = (uint8_t)argument(cpu, 4),
            .allocated = 1
        };
        if (argument(cpu, 2)) guest_string(cpu, argument(cpu, 2), argument(cpu, 0), font->face, sizeof font->face);
        cpu->ax = ODDBALLZ_FONT_BASE + index;
        break;
    }
    cpu->sp += 34;
}

void GDI_DELETEOBJECT(CPU *cpu) {
    const uint16_t handle = argument(cpu, 0);
    OddballzFont *font = guest_font(handle);
    if (!font) {
        delete_win16_object(cpu);
        return;
    }
    cpu->ax = 1;
    for (unsigned i = 0; i < sizeof display_contexts; i++)
        if (display_contexts[i] && context_objects[i][3] == handle) cpu->ax = 0;
    if (cpu->ax) font->allocated = 0;
    cpu->sp += 6;
}

EM_JS(void, browser_font_metrics, (const char *face, int size, int width, int weight, int italic, uint16_t *output), {
    const metrics = [Math.ceil(size * .8), Math.ceil(size * .2), width || Math.ceil(size / 2), width || size];
    if (typeof OffscreenCanvas === 'function') {
        const context = Module.measurementContext ||= new OffscreenCanvas(1, 1).getContext('2d');
        const name = UTF8ToString(face).replace(/[^A-Za-z0-9 _-]/g, '') || 'MS Sans Serif';
        context.font = (italic ? 'italic ' : '') + weight + ' ' + size + 'px "' + name + '", "MS Sans Serif", Arial';
        const sample = context.measureText('ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz');
        metrics[0] = Math.ceil(sample.fontBoundingBoxAscent || metrics[0]);
        metrics[1] = Math.ceil(sample.fontBoundingBoxDescent || metrics[1]);
        if (!width) {
            metrics[2] = Math.ceil(sample.width / 52);
            metrics[3] = Math.ceil(context.measureText('W').width);
        }
    }
    HEAPU16.set(metrics, output >> 1);
});

void GDI_GETTEXTMETRICS(CPU *cpu) {
    const uint16_t context = argument(cpu, 4), segment = argument(cpu, 2), offset = argument(cpu, 0);
    cpu->ax = 0;
    if (segment && valid_context(context)) {
        const OddballzFont system_font = {.height = 12, .weight = 400, .face = "MS Sans Serif"};
        const OddballzFont *font = guest_font(context_objects[context - CONTEXT_BASE][3]);
        if (!font) font = &system_font;
        const int height = abs(font->height);
        const int weight = font->weight >= 100 && font->weight <= 900 ? font->weight : 400;
        uint16_t measured[4];
        browser_font_metrics(font->face, height > 0 && height <= 256 ? height : 12, abs(font->width),
                             weight, font->italic, measured);
        const uint16_t words[8] = {
            measured[0] + measured[1], measured[0], measured[1], 0, 0, measured[2], measured[3], weight
        };
        for (unsigned i = 0; i < sizeof words / sizeof words[0]; i++)
            mem_write16(cpu, segment, offset + 2 * i, words[i]);
        const uint8_t bytes[9] = {
            font->italic, font->underline, font->strikeout, ' ', 255, '?', ' ', font->pitch, font->charset
        };
        for (unsigned i = 0; i < sizeof bytes; i++)
            mem_write8(cpu, segment, offset + 16 + i, bytes[i]);
        mem_write16(cpu, segment, offset + 25, 0);
        mem_write16(cpu, segment, offset + 27, 96);
        mem_write16(cpu, segment, offset + 29, 96);
        cpu->ax = 1;
    }
    cpu->sp += 10;
}

void GDI_GETBKMODE(CPU *cpu) {
    const uint16_t context = argument(cpu, 0);
    cpu->ax = valid_context(context) ? background_modes[context - CONTEXT_BASE] : 0;
    cpu->sp += 6;
}

EM_ASYNC_JS(uint16_t, show_oddballz_message_box, (const char *caption, const char *text, uint16_t style), {
    if (typeof Module.onMessageBox !== 'function') {
        throw new Error('The Oddballz host needs an onMessageBox handler');
    }
    return await Module.onMessageBox(UTF8ToString(caption), UTF8ToString(text), style);
});

void inta_oddballz_trace(void) {
    const unsigned first = g_fn_ring_pos > 40 ? g_fn_ring_pos - 40 : 0;
    fputs("Oddballz execution trace:", stderr);
    for (unsigned i = first; i < g_fn_ring_pos; i++)
        fprintf(stderr, " %s", g_fn_ring[i & (RECOMP_FN_RING_SIZE - 1)]);
    fputc('\n', stderr);
}

void USER_MESSAGEBOX(CPU *cpu) {
    char caption[256] = "", text[1024] = "";
    if (argument(cpu, 4)) guest_string(cpu, argument(cpu, 4), argument(cpu, 2), caption, sizeof caption);
    if (argument(cpu, 8)) guest_string(cpu, argument(cpu, 8), argument(cpu, 6), text, sizeof text);
    if (!strcmp(text, "Program Aborted")) {
        char file[256];
        guest_string(cpu, RECOMP_AUTO_DATA_SEG, 0x211E, file, sizeof file);
        fprintf(stderr, "Oddballz startup exception %u for %s\n", mem_read16(cpu, RECOMP_AUTO_DATA_SEG, 0x211C), file);
        inta_oddballz_trace();
    }
    cpu->ax = show_oddballz_message_box(caption, text, argument(cpu, 0));
    cpu->sp += 16;
}

typedef struct {
    uint32_t parent;
    char name[256], value[256];
} OddballzRegistryKey;

static OddballzRegistryKey session_registry[32];
static unsigned session_registry_count;
enum { REGISTRY_FIRST_HANDLE = 0x100 };

static OddballzRegistryKey *registry_key(CPU *cpu, uint32_t parent, uint16_t segment, uint16_t offset) {
    char name[sizeof session_registry[0].name] = "";
    if (segment) guest_string(cpu, segment, offset, name, sizeof name);
    if (!name[0]) {
        if (parent < REGISTRY_FIRST_HANDLE || parent >= REGISTRY_FIRST_HANDLE + session_registry_count) return NULL;
        return &session_registry[parent - REGISTRY_FIRST_HANDLE];
    }
    for (unsigned i = 0; i < session_registry_count; i++) {
        OddballzRegistryKey *key = &session_registry[i];
        if (key->parent == parent && !strcasecmp(key->name, name)) return key;
    }
    if (session_registry_count >= sizeof session_registry / sizeof session_registry[0]) return NULL;
    OddballzRegistryKey *key = &session_registry[session_registry_count++];
    key->parent = parent;
    memcpy(key->name, name, strlen(name) + 1);
    return key;
}

void SHELL_REGCREATEKEY(CPU *cpu) {
    const uint16_t selector = argument(cpu, 2), offset = argument(cpu, 0);
    OddballzRegistryKey *key = selector ? registry_key(cpu, long_argument(cpu, 8), argument(cpu, 6), argument(cpu, 4)) : NULL;
    if (key) mem_write32(cpu, selector, offset, REGISTRY_FIRST_HANDLE + (uint32_t)(key - session_registry));
    cpu->ax = key ? 0 : 87;
    cpu->dx = 0;
    cpu->sp += 16;
}

void SHELL_REGSETVALUE(CPU *cpu) {
    const uint16_t value_selector = argument(cpu, 6), value_offset = argument(cpu, 4);
    OddballzRegistryKey *key = long_argument(cpu, 8) == 1 && value_selector
        ? registry_key(cpu, long_argument(cpu, 16), argument(cpu, 14), argument(cpu, 12)) : NULL;
    if (key) guest_string(cpu, value_selector, value_offset, key->value, sizeof key->value);
    cpu->ax = key ? 0 : 87;
    cpu->dx = 0;
    cpu->sp += 24;
}

void recomp_unreachable(const char *segment, unsigned offset) {
    inta_untranslated_call((unsigned)strtoul(segment, NULL, 10), offset);
}

int inta_oddballz_load_image(uint8_t *image, uint32_t size) {
    if (!image || size != RECOMP_IMAGE_SIZE || loaded) return -1;
    CPU *cpu = &engine_cpu;
    cpu_init(cpu);
    trace_cpu = cpu;
    g_fncount = 1;
    if (!cpu_alloc_mem(cpu, RECOMP_IMAGE_SIZE + (24u << 20))) {
        free(image);
        return -2;
    }
    memcpy(cpu->mem, image, size);
    free(image);

    for (uint32_t selector = 0; selector < 65536; selector++)
        cpu->sel_base[selector] = RECOMP_GUARD_BASE;
    for (uint32_t segment = 0; segment <= RECOMP_NUM_SEG; segment++)
        cpu->sel_base[segment] = SEG_SEGMENT_BASE[segment];

    for (unsigned i = 0; i + 1 < RECOMP_NUM_MODULES; i++) {
        const RecompModule *module = &RECOMP_MODULES[i];
        if (!module->is_dll || !module->cs) continue;
        cpu->ds = cpu->es = cpu->di = module->dgroup;
        cpu->ss = RECOMP_STACK_SEG;
        cpu->sp = RECOMP_STACK_SP ? RECOMP_STACK_SP : 0xFFFE;
        cpu->cs = module->cs;
        cpu->cx = module->heap;
        cpu->si = 0;
        fprintf(stderr, "Oddballz initializing %s at %04X:%04X\n", module->name, module->cs, module->ip);
        dispatch_far(cpu, module->cs, module->ip);
        if (!cpu->ax) {
            fprintf(stderr, "Oddballz module %s reported initialization failure\n", module->name);
            cpu_free(cpu);
            return 0;
        }
    }
    /* A Win16 task already owns a message queue before it calls SetMessageQueue. */
    if (!message_queue) {
        enum { DEFAULT_QUEUE_CAPACITY = 8 };
        message_queue = calloc(DEFAULT_QUEUE_CAPACITY, sizeof *message_queue);
        if (!message_queue) {
            cpu_free(cpu);
            return -2;
        }
        message_capacity = DEFAULT_QUEUE_CAPACITY;
    }
    queue_owner = RECOMP_AUTO_DATA_SEG;
    if (!colors_ready) initialize_stock_palette();
    loaded = 1;
    return 1;
}
