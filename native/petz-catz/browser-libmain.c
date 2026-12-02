/* Private host bring-up for the AOT-translated Catz retail DLL. */
#include "segments.h"
#include "ne_resources.h"
#include "recomp_game.h"
#include <time.h>
#include <ctype.h>
#include <math.h>
#include <strings.h>
#include <dirent.h>
#include <fnmatch.h>
#include <sys/stat.h>
#include <emscripten.h>

const char *g_fn_ring[RECOMP_FN_RING_SIZE];
unsigned g_fn_ring_pos;
int g_fncount;
int g_watch_ds;
uint16_t g_wsel;
static CPU *trace_cpu;
static uint16_t display_width = 640, display_height = 480, panel_top = 64;

void recomp_fn_hit(const char *name) {
    if (!trace_cpu) return;
    static unsigned events;
    if (events >= 24) return;
    if (!strcmp(name, "seg034_32AD") || !strcmp(name, "seg034_33C4") || !strcmp(name, "seg044_328C") ||
        !strcmp(name, "seg044_32FB") || !strcmp(name, "seg044_3307") || !strcmp(name, "seg044_33C1") ||
        !strcmp(name, "seg063_3E54") || !strcmp(name, "seg063_3FF7") || !strcmp(name, "seg043_12ED")) {
        events++;
        fprintf(stderr, "Original scene function %s, desktop=%u activeWindow=%u\n", name,
            mem_read16(trace_cpu, SEG_51, 0x0064), mem_read16(trace_cpu, SEG_66, 0x1786));
        if (!strcmp(name, "seg044_328C")) {
            const uint16_t bp = trace_cpu->bp, ss = trace_cpu->ss;
            const uint16_t off = mem_read16(trace_cpu, ss, bp + 6), seg = mem_read16(trace_cpu, ss, bp + 8);
            fprintf(stderr, "Desktop capture port %04X:%04X (%d,%d,%d,%d), destination (%d,%d,%d,%d), source (%d,%d,%d,%d)\n",
                seg, off, (int16_t)mem_read16(trace_cpu, seg, off + 0x3C), (int16_t)mem_read16(trace_cpu, seg, off + 0x3E),
                (int16_t)mem_read16(trace_cpu, seg, off + 0x40), (int16_t)mem_read16(trace_cpu, seg, off + 0x42),
                (int16_t)mem_read16(trace_cpu, ss, bp - 0x34), (int16_t)mem_read16(trace_cpu, ss, bp - 0x32),
                (int16_t)mem_read16(trace_cpu, ss, bp - 0x30), (int16_t)mem_read16(trace_cpu, ss, bp - 0x2E),
                (int16_t)mem_read16(trace_cpu, ss, bp - 0x2C), (int16_t)mem_read16(trace_cpu, ss, bp - 0x2A),
                (int16_t)mem_read16(trace_cpu, ss, bp - 0x28), (int16_t)mem_read16(trace_cpu, ss, bp - 0x26));
        }
    }
}

/* Match the original pcrecomp Win16 host's ABI and flag values. */
void KERNEL_LOCALINIT(CPU *cpu) {
    cpu->ax = 1;
    cpu->sp += 10;
}

void KERNEL_GETWINFLAGS(CPU *cpu) {
    cpu->dx = 0;
    cpu->ax = 0x0029;
    cpu->sp += 4;
}

const char *recomp_installed_dir(const char *directory) { return directory; }

const RecompModule *recomp_module_of_hinst(uint16_t handle) {
    for (unsigned i = 0; i < RECOMP_NUM_MODULES; i++)
        if (RECOMP_MODULES[i].dgroup == handle) return &RECOMP_MODULES[i];
    return NULL;
}

static uint16_t argument(CPU *cpu, uint16_t index) {
    return mem_read16(cpu, cpu->ss, (uint16_t)(cpu->sp + 4 + index));
}

static void guest_string(CPU *cpu, uint16_t seg, uint16_t offset, char *out, size_t capacity) {
    size_t i = 0;
    for (; i + 1 < capacity; i++) {
        out[i] = mem_read8(cpu, seg, (uint16_t)(offset + i));
        if (!out[i]) break;
    }
    out[i] = '\0';
}

void KERNEL_OUTPUTDEBUGSTRING(CPU *cpu) {
    char text[256] = "";
    if (argument(cpu, 2)) guest_string(cpu, argument(cpu, 2), argument(cpu, 0), text, sizeof text);
    if (*text) fprintf(stderr, "Engine diagnostic: %s\n", text);
    cpu->sp += 8;
}

enum { WIN87_HANDLE = 0x0040 };
static uint32_t floating_point_error_handler;

void WIN87EM___FPMATH(CPU *cpu) {
    switch (cpu->bx) {
    case 0:
        cpu->flags &= ~FLAG_CF;
        fpu_init(cpu);
        break;
    case 1:
        fpu_init(cpu);
        break;
    case 2:
        floating_point_error_handler = 0;
        break;
    case 3:
        floating_point_error_handler = ((uint32_t)cpu->dx << 16) | cpu->ax;
        break;
    default:
        fprintf(stderr, "Unsupported Win87 floating-point control BX=%04X\n", cpu->bx);
        abort();
    }
    cpu->sp += 4;
}

void KERNEL_LOADLIBRARY(CPU *cpu) {
    char name[128];
    guest_string(cpu, argument(cpu, 2), argument(cpu, 0), name, sizeof name);
    uint16_t handle = !strcmp(name, "WIN87EM") ? WIN87_HANDLE : ne_loadlib(name, NULL);
    fprintf(stderr, "LoadLibrary(%s) = %u\n", name, handle);
    cpu->ax = handle;
    cpu->sp += 8;
}

void KERNEL_GETPROCADDRESS(CPU *cpu) {
    const uint16_t offset = argument(cpu, 0);
    const uint16_t segment = argument(cpu, 2);
    char name[128];
    uint16_t target_segment = 0, target_offset = 0;
    if (segment) guest_string(cpu, segment, offset, name, sizeof name);
    int found = ne_proc_address(argument(cpu, 4), segment ? name : NULL,
                                segment ? 0 : offset, &target_segment, &target_offset);
    if (segment) fprintf(stderr, "GetProcAddress(%04X, %s) = %04X:%04X\n", argument(cpu, 4), name, target_segment, target_offset);
    cpu->ax = found ? target_offset : 0;
    cpu->dx = found ? target_segment : 0;
    cpu->sp += 10;
}

static uint16_t copy_guest_string(CPU *cpu, const char *text, uint16_t seg,
                                  uint16_t off, uint16_t capacity) {
    uint16_t i = 0;
    if (!capacity) return 0;
    for (; text[i] && i + 1 < capacity; i++)
        mem_write8(cpu, seg, (uint16_t)(off + i), (uint8_t)text[i]);
    mem_write8(cpu, seg, (uint16_t)(off + i), 0);
    return i;
}

static char *trim(char *text) {
    while (isspace((unsigned char)*text)) text++;
    char *end = text + strlen(text);
    while (end > text && isspace((unsigned char)end[-1])) *--end = 0;
    return text;
}

typedef struct {
    char file[128], section[128], key[128], value[512];
} ProfileEntry;
static ProfileEntry *profile_entries;
static size_t profile_count;

EM_JS(void, report_profile_change, (const char *file, const char *section, const char *key, const char *value), {
    Module.onProfile?.(UTF8ToString(file), UTF8ToString(section), UTF8ToString(key), UTF8ToString(value));
});

EM_JS(void, report_pet_restore, (const char *value), {
    Module.onPetRestore?.(UTF8ToString(value));
});

static const char *profile_leaf(const char *name) {
    const char *leaf = name;
    for (const char *p = name; *p; p++) if (*p == '\\' || *p == '/') leaf = p + 1;
    return leaf;
}

static ProfileEntry *profile_entry(const char *file, const char *section, const char *key) {
    const char *leaf = profile_leaf(file);
    for (size_t i = 0; i < profile_count; i++) {
        ProfileEntry *entry = &profile_entries[i];
        if (!strcasecmp(entry->file, leaf) && !strcasecmp(entry->section, section) && !strcasecmp(entry->key, key)) return entry;
    }
    return NULL;
}

static int read_profile(const char *name, const char *section, const char *key, char *value, size_t size) {
    const char *leaf = profile_leaf(name);
    const ProfileEntry *override = profile_entry(leaf, section, key);
    if (override) {
        snprintf(value, size, "%s", override->value);
        return 1;
    }
    size_t length = strlen(leaf);
    if (length < 5 || (strcasecmp(leaf + length - 4, ".ini") && strcasecmp(leaf + length - 4, ".cat"))) return 0;
    char path[272];
    snprintf(path, sizeof path, "/game/%s", leaf);
    FILE *profile = fopen(path, "rb");
    if (!profile) {
        for (char *p = path + 6; *p; p++) *p = (char)toupper((unsigned char)*p);
        profile = fopen(path, "rb");
    }
    if (!profile) return 0;
    int matched = 0, found = 0;
    char line[1024];
    while (fgets(line, sizeof line, profile)) {
        char *text = trim(line);
        if (*text == '[') {
            char *end = strchr(text, ']');
            if (!end) { matched = 0; continue; }
            *end = 0;
            matched = !strcasecmp(trim(text + 1), section);
            continue;
        }
        if (!matched || !*text || *text == ';') continue;
        char *value_start = strchr(text, '=');
        if (!value_start) continue;
        *value_start++ = 0;
        if (strcasecmp(trim(text), key)) continue;
        value_start = trim(value_start);
        char *end = value_start + strlen(value_start);
        if (end - value_start >= 2 && (*value_start == '"' || *value_start == '\'') && end[-1] == *value_start) {
            end[-1] = 0;
            value_start++;
        }
        snprintf(value, size, "%s", value_start);
        found = 1;
        break;
    }
    fclose(profile);
    return found;
}

void KERNEL_GETPRIVATEPROFILESTRING(CPU *cpu) {
    char file[192] = "", section[128] = "", key[128] = "", value[1024] = "";
    if (argument(cpu, 2)) guest_string(cpu, argument(cpu, 2), argument(cpu, 0), file, sizeof file);
    if (argument(cpu, 12)) guest_string(cpu, argument(cpu, 12), argument(cpu, 10), value, sizeof value);
    if (argument(cpu, 16)) guest_string(cpu, argument(cpu, 16), argument(cpu, 14), key, sizeof key);
    if (argument(cpu, 20)) guest_string(cpu, argument(cpu, 20), argument(cpu, 18), section, sizeof section);
    if (!*section || !*key) {
        fprintf(stderr, "Profile enumeration is not implemented\n");
        abort();
    }
    const int found = read_profile(file, section, key, value, sizeof value);
    if (found && !strcasecmp(key, "petName") && *value) report_pet_restore(value);
    if (!found) {
        for (int i = 0; recomp_game.ini_fallbacks[i]; i++)
            if (read_profile(recomp_game.ini_fallbacks[i], section, key, value, sizeof value)) break;
    }
    if (!*value && !strcasecmp(key, "Panel Window Location")) {
        const int left = display_width - 180;
        const int top = panel_top < display_height - 341 ? panel_top : display_height - 341;
        snprintf(value, sizeof value, "%d %d %d %d", left, top, left + 168, top + 333);
    }
    if (!*value) {
        for (int i = 0; recomp_game.ini_defaults[i]; i += 2)
            if (!strcasecmp(key, recomp_game.ini_defaults[i])) {
                snprintf(value, sizeof value, "%s", recomp_game.ini_defaults[i + 1]);
                break;
            }
    }
    cpu->ax = copy_guest_string(cpu, value, argument(cpu, 8), argument(cpu, 6), argument(cpu, 4));
    cpu->sp += 26;
}

static int write_profile(const char *file, const char *section, const char *key, const char *value) {
    const char *leaf = profile_leaf(file);
    if (!*leaf || !*key || !*section || strlen(leaf) >= sizeof profile_entries[0].file) return 0;
    ProfileEntry *entry = profile_entry(leaf, section, key);
    if (!entry) {
        if (profile_count >= 2048) return 0;
        ProfileEntry *updated = realloc(profile_entries, (profile_count + 1) * sizeof *updated);
        if (!updated) return 0;
        profile_entries = updated;
        entry = &profile_entries[profile_count++];
        snprintf(entry->file, sizeof entry->file, "%s", leaf);
        snprintf(entry->section, sizeof entry->section, "%s", section);
        snprintf(entry->key, sizeof entry->key, "%s", key);
    }
    snprintf(entry->value, sizeof entry->value, "%s", value);
    if (strcasecmp(key, "Serial Number") && strcasecmp(leaf, "WIN.INI")) report_profile_change(leaf, section, key, value);
    return 1;
}

static int write_profile_arguments(CPU *cpu, const char *file, uint16_t offset) {
    char section[128] = "", key[128] = "", value[512] = "";
    if (argument(cpu, offset + 2)) guest_string(cpu, argument(cpu, offset + 2), argument(cpu, offset), value, sizeof value);
    if (argument(cpu, offset + 6)) guest_string(cpu, argument(cpu, offset + 6), argument(cpu, offset + 4), key, sizeof key);
    if (argument(cpu, offset + 10)) guest_string(cpu, argument(cpu, offset + 10), argument(cpu, offset + 8), section, sizeof section);
    return write_profile(file, section, key, value);
}

void KERNEL_WRITEPRIVATEPROFILESTRING(CPU *cpu) {
    char file[192] = "";
    if (argument(cpu, 2)) guest_string(cpu, argument(cpu, 2), argument(cpu, 0), file, sizeof file);
    cpu->ax = write_profile_arguments(cpu, file, 4);
    cpu->sp += 20;
}

void KERNEL_WRITEPROFILESTRING(CPU *cpu) {
    cpu->ax = write_profile_arguments(cpu, "WIN.INI", 0);
    cpu->sp += 16;
}

void KERNEL_GETPRIVATEPROFILEINT(CPU *cpu) {
    char file[192] = "", section[128] = "", key[128] = "", value[128] = "";
    if (argument(cpu, 2)) guest_string(cpu, argument(cpu, 2), argument(cpu, 0), file, sizeof file);
    if (argument(cpu, 8)) guest_string(cpu, argument(cpu, 8), argument(cpu, 6), key, sizeof key);
    if (argument(cpu, 12)) guest_string(cpu, argument(cpu, 12), argument(cpu, 10), section, sizeof section);
    if (!read_profile(file, section, key, value, sizeof value)) {
        for (int i = 0; recomp_game.ini_fallbacks[i]; i++)
            if (read_profile(recomp_game.ini_fallbacks[i], section, key, value, sizeof value)) break;
    }
    char *end;
    const long number = strtol(value, &end, 10);
    cpu->ax = end != value ? (uint16_t)number : argument(cpu, 4);
    cpu->sp += 18;
}

void dispatch_far(CPU *cpu, uint16_t segment, uint16_t offset);

typedef struct { char name[64]; uint16_t segment, offset, icon, cursor, instance; } WindowClass;
typedef struct { char label[96]; uint16_t id, flags; } MenuItem;
typedef struct {
    char class_name[24], text[96];
    int16_t x, y, width, height, scroll_min, scroll_max, scroll_position;
    uint16_t id, limit, checked;
    uint32_t style;
} DialogControl;
typedef struct {
    char title[128];
    WindowClass *window_class;
    uint16_t parent, menu, instance;
    int16_t x, y, width, height;
    uint32_t style, parameter;
    MenuItem menu_items[16];
    uint16_t menu_count, visible, dirty, font, modal_finished, modal_result;
    WindowClass dialog_class;
    DialogControl *controls;
    uint16_t control_count;
} Window;

static WindowClass window_classes[128];
static Window windows[128];
static uint16_t class_count, window_count;
static uint16_t application_window, playpen_surface;
static uint8_t display_contexts[128];
static uint16_t context_objects[128][4];
static uint16_t context_windows[128];
static uint16_t context_palettes[128];
static uint32_t text_colors[128], background_colors[128];
static uint16_t background_modes[128];
static int16_t viewport_origins[128][2];
static int16_t pen_positions[128][2];

enum { MAX_DISPLAY_WIDTH = 1024, MAX_DISPLAY_HEIGHT = 640, DISPLAY_COLORS = 256, CONTEXT_BASE = 0x0D00 };
#define DISPLAY_WIDTH display_width
#define DISPLAY_HEIGHT display_height
enum { BITMAP_BASE = 0x0B01, PALETTE_BASE = 0x0E01, DESKTOP_HANDLE = 0x0100, FOREGROUND_HANDLE = 0x0101 };
enum { DESKTOP_BACKGROUND_INDEX = 254 };

typedef struct { uint16_t selector, width, height, stride; int top_down, wing; uint8_t colors[256][3]; } IndexedBitmap;
static IndexedBitmap bitmaps[128];
static uint8_t palettes[32][256][3];
static uint8_t palette_used[32];
static uint32_t brush_colors[128];
static uint8_t brush_used[128];
static uint32_t pen_colors[128];
static uint8_t pen_used[128];
static uint8_t active_colors[256][3];
static int colors_ready;
static uint8_t rgba_pixels[MAX_DISPLAY_WIDTH * MAX_DISPLAY_HEIGHT * 4];
enum { BRUSH_BASE = 0x1001, PEN_BASE = 0x1101, DEFAULT_MONO_BITMAP = 0x0F20 };

uint16_t inta_alloc_bitmap(CPU *cpu, uint32_t bytes);
uint32_t inta_allocation_size(uint16_t selector);
void inta_free_bitmap(CPU *cpu, uint16_t selector);

EM_JS(void, present_frame, (uint8_t *rgba, uint16_t width, uint16_t height, int desktop), {
    if (typeof Module.onFrame === 'function') Module.onFrame(HEAPU8.subarray(rgba, rgba + width * height * 4), width, height, Boolean(desktop));
});

static int desktop_mode(CPU *cpu) {
    return mem_read16(cpu, SEG_51, 0x0064) != 0;
}

enum { SHELF_OBJECT = 0x22, SHELF_RECT_OFFSET = 0x124, SHELF_UPDATE_MESSAGE = 0x7FF2 };
enum { SHELF_BITMAP_WIDTH = 168, SHELF_BITMAP_HEIGHT = 333 };
typedef struct { int16_t left, top, right, bottom; } ShelfRect;
static int split_shelf;
static uint16_t shelf_bitmap_selector;
static uint8_t shelf_indexes[SHELF_BITMAP_WIDTH * SHELF_BITMAP_HEIGHT];
static uint8_t shelf_palette[256][3];
static uint8_t shelf_rgba[(SHELF_BITMAP_WIDTH - 1) * SHELF_BITMAP_HEIGHT * 4];

/* This is the original scene's lookup for its registered supply-shelf object. */
static uint32_t shelf_object(CPU *cpu) {
    const uint16_t scene_seg = mem_read16(cpu, SEG_51, 2), scene_off = mem_read16(cpu, SEG_51, 0);
    if (!scene_seg) return 0;
    const int16_t index = (int16_t)mem_read16(cpu, scene_seg, scene_off + 0x154 + 2 * SHELF_OBJECT);
    if (index < 0 || index >= (int16_t)mem_read16(cpu, scene_seg, scene_off + 0x14C)) return 0;
    const uint16_t list_seg = mem_read16(cpu, scene_seg, scene_off + 0x152);
    const uint16_t list_off = mem_read16(cpu, scene_seg, scene_off + 0x150);
    if (!list_seg) return 0;
    const uint32_t shelf = mem_read32(cpu, list_seg, list_off + 4 * index);
    if (!(shelf >> 16) || mem_read16(cpu, shelf >> 16, (uint16_t)shelf + 0x13E) != SHELF_OBJECT) return 0;
    return shelf;
}

static ShelfRect shelf_rect(CPU *cpu, uint32_t shelf) {
    const uint16_t seg = shelf >> 16, off = (uint16_t)shelf + SHELF_RECT_OFFSET;
    return (ShelfRect){
        (int16_t)mem_read16(cpu, seg, off), (int16_t)mem_read16(cpu, seg, off + 2),
        (int16_t)mem_read16(cpu, seg, off + 4), (int16_t)mem_read16(cpu, seg, off + 6)
    };
}

EM_JS(void, present_shelf_rect, (int left, int top, int width, int height, int visible), {
    Module.onShelfRect?.(left, top, width, height, Boolean(visible));
});

static void update_shelf_rect(CPU *cpu) {
    const uint32_t shelf = shelf_object(cpu);
    if (!shelf) return;
    const ShelfRect rect = shelf_rect(cpu, shelf);
    if (rect.right <= rect.left || rect.bottom <= rect.top) return;
    static ShelfRect previous;
    static int previous_visibility = -1;
    const int visible = mem_read16(cpu, shelf >> 16, (uint16_t)shelf + 0xC6) != 0;
    if (visible == previous_visibility && !memcmp(&rect, &previous, sizeof rect)) return;
    previous = rect;
    previous_visibility = visible;
    present_shelf_rect(rect.left, rect.top, rect.right - rect.left, rect.bottom - rect.top, visible);
}

static void show_frame(CPU *cpu) {
    update_shelf_rect(cpu);
    present_frame(rgba_pixels, DISPLAY_WIDTH, DISPLAY_HEIGHT, desktop_mode(cpu));
}

EM_JS(int, present_sound, (const uint8_t *wav, uint32_t length, uint16_t flags), {
    if (typeof Module.onSound !== 'function') return 0;
    return Module.onSound(length ? HEAPU8.slice(wav, wav + length) : null, flags) ? 1 : 0;
});

EM_JS(uint32_t, measure_text, (const uint8_t *source, uint16_t length), {
    let width = length * 8, height = 16;
    if (typeof OffscreenCanvas === 'function') {
        const context = Module.measurementContext ||= new OffscreenCanvas(1, 1).getContext('2d');
        context.font = '12px "MS Sans Serif", Arial, sans-serif';
        const text = new TextDecoder('windows-1252').decode(HEAPU8.subarray(source, source + length));
        const metrics = context.measureText(text);
        width = Math.ceil(metrics.width);
        height = Math.ceil(metrics.fontBoundingBoxAscent + metrics.fontBoundingBoxDescent) || height;
    }
    return (height << 16) | Math.min(65535, width);
});

EM_JS(uint32_t, text_mask, (const uint8_t *source, uint16_t length, uint8_t *out, uint16_t width, uint16_t height), {
    if (typeof OffscreenCanvas !== 'function') return 0;
    const canvas = Module.textCanvas ||= new OffscreenCanvas(1, 1);
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d',{willReadFrequently:true});
    context.font = '12px "MS Sans Serif", Arial, sans-serif';
    context.textBaseline = 'top';
    context.fillStyle = '#ffffff';
    context.fillText(new TextDecoder('windows-1252').decode(HEAPU8.subarray(source, source+length)),0,0);
    const pixels = context.getImageData(0,0,width,height).data;
    for (let i = 0; i < width * height; i++) HEAPU8[out+i] = pixels[i*4+3];
    return 1;
});

static uint32_t long_argument(CPU *cpu, uint16_t index) {
    return (uint32_t)argument(cpu, index) | ((uint32_t)argument(cpu, index + 2) << 16);
}

static uint16_t call_window(CPU *cpu, uint16_t handle, uint16_t message, uint16_t w_param, uint32_t l_param) {
    const WindowClass *window_class = windows[handle - 1].window_class;
    if (!window_class || !window_class->segment) return 0;
    CPU saved = *cpu;
    uint16_t chains[3] = {mem_read16(cpu, cpu->ss, 0x10), mem_read16(cpu, cpu->ss, 0x14), mem_read16(cpu, cpu->ss, 0x16)};
    for (unsigned i = 0; i < RECOMP_NUM_MODULES; i++) {
        const RecompModule *module = &RECOMP_MODULES[i];
        if (window_class->segment >= module->first_seg && window_class->segment <= module->last_seg)
            cpu->es = cpu->ds = module->dgroup;
    }
    push16(cpu, handle);
    push16(cpu, message);
    push16(cpu, w_param);
    push16(cpu, (uint16_t)(l_param >> 16));
    push16(cpu, (uint16_t)l_param);
    push16(cpu, cpu->cs);
    push16(cpu, 0);
    dispatch_far(cpu, window_class->segment, window_class->offset);
    const uint16_t result = cpu->ax;
    saved.heap_next = cpu->heap_next;
    saved.next_sel = cpu->next_sel;
    *cpu = saved;
    mem_write16(cpu, cpu->ss, 0x10, chains[0]);
    mem_write16(cpu, cpu->ss, 0x14, chains[1]);
    mem_write16(cpu, cpu->ss, 0x16, chains[2]);
    return result;
}

void USER_DESTROYWINDOW(CPU *cpu) {
    const uint16_t handle = argument(cpu, 0);
    cpu->ax = 0;
    if (handle && handle <= window_count && windows[handle - 1].window_class) {
        Window *window = &windows[handle - 1];
        if (recomp_game.destroy_message) call_window(cpu, handle, 2, 0, 0);
        free(window->controls);
        memset(window, 0, sizeof *window);
        while (window_count && !windows[window_count - 1].window_class) window_count--;
        cpu->ax = 1;
    }
    cpu->sp += 6;
}

static uint16_t word(const uint8_t *source) {
    return (uint16_t)(source[0] | source[1] << 8);
}

static uint32_t dword(const uint8_t *source) {
    return (uint32_t)word(source) | (uint32_t)word(source + 2) << 16;
}

static const uint8_t *dialog_string(const uint8_t *source, const uint8_t *end, char *text, size_t capacity) {
    const uint8_t *terminator = memchr(source, 0, (size_t)(end - source));
    if (!terminator) return NULL;
    if (text) {
        const size_t available = (size_t)(terminator - source);
        const size_t length = available < capacity ? available : capacity - 1;
        memcpy(text, source, length);
        text[length] = 0;
    }
    return terminator + 1;
}

static int parse_dialog(const uint8_t *source, uint32_t length, Window *window) {
    if (!source || length < 16) return 0;
    const uint8_t *end = source + length;
    window->style = dword(source);
    window->x = (int16_t)word(source + 5);
    window->y = (int16_t)word(source + 7);
    window->width = (int16_t)word(source + 9);
    window->height = (int16_t)word(source + 11);
    uint8_t count = source[4];
    source += 13;
    for (int i = 0; i < 2 && source; i++) {
        if (source == end) return 0;
        if (*source == 0xFF && end - source >= 3) source += 3;
        else source = dialog_string(source, end, NULL, 0);
    }
    if (!source) return 0;
    source = dialog_string(source, end, window->title, sizeof window->title);
    if (!source) return 0;
    if (window->style & 0x40) {
        if (end - source < 2) return 0;
        source = dialog_string(source + 2, end, NULL, 0);
        if (!source) return 0;
    }
    if (count) window->controls = calloc(count, sizeof *window->controls);
    if (count && !window->controls) return 0;
    static const char *const classes[] = {"Button", "Edit", "Static", "ListBox", "ScrollBar", "ComboBox"};
    while (window->control_count < count && end - source >= 14) {
        DialogControl *control = &window->controls[window->control_count];
        control->limit = sizeof control->text - 1;
        control->scroll_max = 100;
        control->x = (int16_t)word(source);
        control->y = (int16_t)word(source + 2);
        control->width = (int16_t)word(source + 4);
        control->height = (int16_t)word(source + 6);
        control->id = word(source + 8);
        control->style = dword(source + 10);
        source += 14;
        if (source < end && *source >= 0x80 && *source <= 0x85)
            snprintf(control->class_name, sizeof control->class_name, "%s", classes[*source++ - 0x80]);
        else source = dialog_string(source, end, control->class_name, sizeof control->class_name);
        if (!source) break;
        if (source < end && *source == 0xFF && end - source >= 3) source += 3;
        else source = dialog_string(source, end, control->text, sizeof control->text);
        if (!source || source == end || end - source < 1 + *source) break;
        source += 1 + *source;
        window->control_count++;
    }
    return window->control_count == count;
}

static DialogControl *control_for(uint16_t handle, uint16_t id) {
    if (!handle || handle > window_count) return NULL;
    Window *dialog = &windows[handle - 1];
    for (uint16_t i = 0; i < dialog->control_count; i++)
        if (dialog->controls[i].id == id) return &dialog->controls[i];
    return NULL;
}

static DialogControl *control_for_handle(uint16_t handle) {
    if (handle < 0x8000) return NULL;
    const uint16_t window = (handle - 0x8000) >> 8, item = handle & 255;
    if (window >= window_count || item >= windows[window].control_count) return NULL;
    return &windows[window].controls[item];
}

static uint16_t control_handle(uint16_t dialog, const DialogControl *item) {
    return (uint16_t)(0x8000 | ((dialog - 1) << 8) | (item - windows[dialog - 1].controls));
}

EM_JS(void, sync_control, (uint16_t handle, uint16_t id, const char *text, uint16_t limit, uint16_t checked,
        int16_t minimum, int16_t maximum, int16_t position), {
    Module.updateControl?.(handle, id, UTF8ToString(text), limit, checked, minimum, maximum, position);
});

static void update_control(uint16_t handle, const DialogControl *item) {
    sync_control(handle, item->id, item->text, item->limit, item->checked,
                 item->scroll_min, item->scroll_max, item->scroll_position);
}

void USER_GETDLGITEM(CPU *cpu) {
    const uint16_t handle = argument(cpu, 2);
    const DialogControl *item = control_for(handle, argument(cpu, 0));
    cpu->ax = item ? control_handle(handle, item) : 0;
    cpu->sp += 8;
}

void USER_GETDLGITEMTEXT(CPU *cpu) {
    const DialogControl *item = control_for(argument(cpu, 8), argument(cpu, 6));
    const uint16_t segment = argument(cpu, 4);
    cpu->ax = segment ? copy_guest_string(cpu, item ? item->text : "", segment, argument(cpu, 2), argument(cpu, 0)) : 0;
    cpu->sp += 14;
}

void USER_SETDLGITEMTEXT(CPU *cpu) {
    const uint16_t handle = argument(cpu, 6);
    DialogControl *item = control_for(handle, argument(cpu, 4));
    const uint16_t segment = argument(cpu, 2);
    cpu->ax = item != NULL;
    if (item && segment) guest_string(cpu, segment, argument(cpu, 0), item->text, sizeof item->text);
    else if (item) item->text[0] = 0;
    if (item) update_control(handle, item);
    cpu->sp += 12;
}

void USER_SETDLGITEMINT(CPU *cpu) {
    const uint16_t handle = argument(cpu, 6), value = argument(cpu, 2);
    DialogControl *item = control_for(handle, argument(cpu, 4));
    if (item) {
        const int number = argument(cpu, 0) ? (int16_t)value : (int)value;
        snprintf(item->text, sizeof item->text, "%d", number);
        update_control(handle, item);
    }
    cpu->sp += 12;
}

void USER_GETDLGITEMINT(CPU *cpu) {
    const DialogControl *item = control_for(argument(cpu, 8), argument(cpu, 6));
    const uint16_t segment = argument(cpu, 4);
    const int is_signed = argument(cpu, 0) != 0;
    const char *text = item ? item->text : "";
    char *end;
    const long value = strtol(text, &end, 10);
    const int valid = end != text && value >= (is_signed ? INT16_MIN : 0) &&
                      value <= (is_signed ? INT16_MAX : UINT16_MAX);
    cpu->ax = valid ? (uint16_t)value : 0;
    if (segment) mem_write16(cpu, segment, argument(cpu, 2), valid);
    cpu->sp += 14;
}

static void set_scroll_position(DialogControl *item, int16_t position) {
    if (position < item->scroll_min) position = item->scroll_min;
    if (position > item->scroll_max) position = item->scroll_max;
    item->scroll_position = position;
}

void USER_SETSCROLLRANGE(CPU *cpu) {
    const uint16_t handle = argument(cpu, 8);
    DialogControl *item = control_for_handle(handle);
    const int16_t minimum = (int16_t)argument(cpu, 4), maximum = (int16_t)argument(cpu, 2);
    if (item && argument(cpu, 6) == 2 && minimum <= maximum) {
        item->scroll_min = minimum;
        item->scroll_max = maximum;
        set_scroll_position(item, item->scroll_position);
        update_control((handle - 0x8000) / 256 + 1, item);
    }
    cpu->sp += 14;
}

void USER_SETSCROLLPOS(CPU *cpu) {
    const uint16_t handle = argument(cpu, 6);
    DialogControl *item = control_for_handle(handle);
    cpu->ax = 0;
    if (item && argument(cpu, 4) == 2) {
        cpu->ax = (uint16_t)item->scroll_position;
        set_scroll_position(item, (int16_t)argument(cpu, 2));
        update_control((handle - 0x8000) / 256 + 1, item);
    }
    cpu->sp += 12;
}

static uint16_t focused_control;

void USER_GETFOCUS(CPU *cpu) {
    cpu->ax = focused_control;
    cpu->sp += 4;
}

EM_JS(void, play_message_beep, (void), { Module.onMessageBeep?.(); });

void USER_MESSAGEBEEP(CPU *cpu) {
    play_message_beep();
    cpu->ax = 1;
    cpu->sp += 6;
}

void USER_CHECKDLGBUTTON(CPU *cpu) {
    const uint16_t handle = argument(cpu, 4);
    DialogControl *item = control_for(handle, argument(cpu, 2));
    cpu->ax = item != NULL;
    if (item) {
        item->checked = argument(cpu, 0) <= 2 ? argument(cpu, 0) : 0;
        update_control(handle, item);
    }
    cpu->sp += 10;
}

void USER_ISDLGBUTTONCHECKED(CPU *cpu) {
    const DialogControl *item = control_for(argument(cpu, 2), argument(cpu, 0));
    cpu->ax = item ? item->checked : 0;
    cpu->sp += 8;
}

void USER_CHECKRADIOBUTTON(CPU *cpu) {
    const uint16_t handle = argument(cpu, 6), first = argument(cpu, 4), last = argument(cpu, 2), checked = argument(cpu, 0);
    cpu->ax = handle && handle <= window_count;
    if (cpu->ax) {
        Window *dialog = &windows[handle - 1];
        for (uint16_t i = 0; i < dialog->control_count; i++) {
            DialogControl *item = &dialog->controls[i];
            if (item->id >= first && item->id <= last) {
                item->checked = item->id == checked;
                update_control(handle, item);
            }
        }
    }
    cpu->sp += 12;
}

static uint16_t create_dialog(CPU *cpu, uint16_t base, uint32_t parameter) {
    const uint16_t template_seg = argument(cpu, base + 8), template_id = argument(cpu, base + 6);
    const uint16_t instance = argument(cpu, base + 10);
    char name[64] = "";
    if (template_seg) guest_string(cpu, template_seg, template_id, name, sizeof name);
    const uint16_t resource = ne_find_resource(instance, 5, NULL, template_seg ? -1 : template_id, name);
    uint32_t length = 0;
    const uint8_t *bytes = resource ? ne_resource_bytes(resource, &length) : NULL;
    if (bytes && window_count < 128) {
        Window *dialog = &windows[window_count];
        if (parse_dialog(bytes, length, dialog)) {
            dialog->parent = argument(cpu, base + 4);
            dialog->instance = instance;
            dialog->dialog_class.segment = argument(cpu, base + 2);
            dialog->dialog_class.offset = argument(cpu, base);
            dialog->window_class = &dialog->dialog_class;
            dialog->visible = (dialog->style & 0x10000000u) != 0;
            dialog->dirty = 1;
            dialog->font = 0x0F0D;
            const uint16_t handle = ++window_count;
            fprintf(stderr, "Created original dialog %u: %s (%u controls)\n", template_id, dialog->title, dialog->control_count);
            if (dialog->dialog_class.segment) call_window(cpu, handle, 0x0110, handle, parameter);
            return handle;
        } else {
            free(dialog->controls);
            memset(dialog, 0, sizeof *dialog);
        }
    }
    return 0;
}

void USER_CREATEDIALOG(CPU *cpu) {
    cpu->ax = create_dialog(cpu, 0, 0);
    cpu->sp += 16;
}

void USER_SENDMESSAGE(CPU *cpu) {
    const uint16_t handle = argument(cpu, 8), message = argument(cpu, 6), w_param = argument(cpu, 4);
    const uint32_t l_param = long_argument(cpu, 0);
    cpu->ax = cpu->dx = 0;
    DialogControl *item = control_for_handle(handle);
    if (item) {
        const uint16_t segment = (uint16_t)(l_param >> 16), offset = (uint16_t)l_param;
        switch (message) {
        case 0x000C:
            if (segment) guest_string(cpu, segment, offset, item->text, sizeof item->text);
            else item->text[0] = 0;
            cpu->ax = 1;
            break;
        case 0x000D:
            if (segment) cpu->ax = copy_guest_string(cpu, item->text, segment, offset, w_param);
            break;
        case 0x000E:
            cpu->ax = (uint16_t)strlen(item->text);
            break;
        case 0x0415: case 0x00C5:
            item->limit = w_param && w_param < sizeof item->text ? w_param : sizeof item->text - 1;
            break;
        }
    } else if (handle && handle <= window_count) {
        Window *window = &windows[handle - 1];
        const uint16_t segment = (uint16_t)(l_param >> 16), offset = (uint16_t)l_param;
        switch (message) {
        case 0x000C:
            if (segment) guest_string(cpu, segment, offset, window->title, sizeof window->title);
            else window->title[0] = 0;
            cpu->ax = 1;
            break;
        case 0x000D:
            if (segment) cpu->ax = copy_guest_string(cpu, window->title, segment, offset, w_param);
            break;
        case 0x000E:
            cpu->ax = (uint16_t)strlen(window->title);
            break;
        case 0x0030:
            window->font = w_param;
            if (l_param) window->dirty = 1;
            break;
        case 0x0031:
            cpu->ax = window->font;
            break;
        default:
            cpu->ax = call_window(cpu, handle, message, w_param, l_param);
            break;
        }
    }
    cpu->sp += 14;
}

void USER_DEFWINDOWPROC(CPU *cpu) {
    const uint16_t handle = argument(cpu, 8), message = argument(cpu, 6), w_param = argument(cpu, 4);
    const uint32_t parameter = long_argument(cpu, 0);
    const uint16_t seg = (uint16_t)(parameter >> 16), off = (uint16_t)parameter;
    cpu->ax = cpu->dx = 0;
    if (handle && handle <= window_count) {
        Window *window = &windows[handle - 1];
        switch (message) {
        case 0x000C:
            if (seg) guest_string(cpu, seg, off, window->title, sizeof window->title);
            else window->title[0] = 0;
            cpu->ax = 1;
            break;
        case 0x000D:
            if (seg) cpu->ax = copy_guest_string(cpu, window->title, seg, off, w_param);
            break;
        case 0x000E:
            cpu->ax = (uint16_t)strlen(window->title);
            break;
        case 0x0020: case 0x0081:
            cpu->ax = 1;
            break;
        case 0x0084:
            cpu->ax = 1;
            break;
        }
    }
    cpu->sp += 14;
}

static void load_graphic(CPU *cpu, uint16_t group_type, uint16_t image_type) {
    const uint16_t instance = argument(cpu, 4), name_segment = argument(cpu, 2), name_offset = argument(cpu, 0);
    char name[64] = "";
    if (name_segment) guest_string(cpu, name_segment, name_offset, name, sizeof name);
    cpu->ax = 0;
    if (!instance) {
        if (!name_segment && name_offset >= 32512 && name_offset <= 32651) cpu->ax = name_offset;
    } else {
        const int id = name_segment ? -1 : name_offset;
        cpu->ax = ne_find_resource(instance, group_type, NULL, id, name);
        if (!cpu->ax) cpu->ax = ne_find_resource(instance, image_type, NULL, id, name);
    }
    cpu->sp += 10;
}

void USER_LOADICON(CPU *cpu) { load_graphic(cpu, 14, 3); }
void USER_LOADCURSOR(CPU *cpu) { load_graphic(cpu, 12, 1); }

void USER_DESTROYICON(CPU *cpu) {
    const uint16_t handle = argument(cpu, 0);
    /* Icon resources share the loaded module and are released with the session. */
    cpu->ax = handle != 0;
    cpu->sp += 6;
}

void KERNEL_FREELIBRARY(CPU *cpu) {
    /* The original translated modules and their resources share a session lifetime. */
    cpu->sp += 6;
}

static uint16_t cursor_handle = 32512;
static uint8_t keyboard[256];
EM_ASYNC_JS(void, yield_for_message, (), { await new Promise(resolve => setTimeout(resolve, 8)); });

void inta_catz_set_key(uint16_t key, uint16_t down) {
    if (key >= sizeof keyboard) return;
    if (down) keyboard[key] |= 3;
    else keyboard[key] &= 1;
}

void USER_GETASYNCKEYSTATE(CPU *cpu) {
    const uint16_t key = argument(cpu, 0);
    static unsigned mouse_polls;
    if ((key == 1 || key == 2 || key == 4) && (++mouse_polls & 127u) == 0) yield_for_message();
    cpu->ax = 0;
    if (key < sizeof keyboard) {
        const unsigned state = keyboard[key];
        cpu->ax = (state & 2 ? 0x8000 : 0) | (state & 1);
        keyboard[key] &= 2;
    }
    cpu->sp += 6;
}

void USER_GETKEYSTATE(CPU *cpu) {
    const uint16_t key = argument(cpu, 0);
    cpu->ax = key < sizeof keyboard && (keyboard[key] & 2) ? 0x8000 : 0;
    cpu->sp += 6;
}

void USER_SETCURSOR(CPU *cpu) {
    cpu->ax = cursor_handle;
    cursor_handle = argument(cpu, 0);
    cpu->sp += 6;
}

void USER_GETSYSTEMMETRICS(CPU *cpu) {
    const uint16_t index = argument(cpu, 0);
    switch (index) {
    case 0: case 16: cpu->ax = DISPLAY_WIDTH; break;
    case 1: cpu->ax = DISPLAY_HEIGHT; break;
    case 17: cpu->ax = DISPLAY_HEIGHT - 18; break;
    case 2: case 3: cpu->ax = 16; break;
    case 4: case 15: cpu->ax = 18; break;
    case 5: case 6: cpu->ax = 1; break;
    case 7: case 8: case 32: case 33: cpu->ax = 2; break;
    default: cpu->ax = 0; break;
    }
    cpu->sp += 6;
}

static uint16_t allocate_context(void) {
    for (uint16_t i = 0; i < sizeof display_contexts; i++) {
        if (!display_contexts[i]) {
            display_contexts[i] = 1;
            memset(context_objects[i], 0, sizeof context_objects[i]);
            context_windows[i] = 0;
            context_palettes[i] = 0;
            text_colors[i] = 0;
            background_colors[i] = 0xFFFFFF;
            background_modes[i] = 2;
            viewport_origins[i][0] = viewport_origins[i][1] = 0;
            pen_positions[i][0] = pen_positions[i][1] = 0;
            return CONTEXT_BASE + i;
        }
    }
    return 0;
}

static int valid_context(uint16_t handle) {
    return handle >= CONTEXT_BASE && handle - CONTEXT_BASE < sizeof display_contexts
        && display_contexts[handle - CONTEXT_BASE];
}

static IndexedBitmap *bitmap_for(uint16_t handle) {
    const int i = (int)handle - BITMAP_BASE;
    return i >= 0 && i < 128 && bitmaps[i].selector ? &bitmaps[i] : NULL;
}

static int prepare_colors(void) {
    if (!colors_ready) {
        const uint16_t resource = ne_find_resource(0, recomp_game.palette_type, NULL, recomp_game.palette_id, NULL);
        uint32_t length = 0;
        const uint8_t *bytes = resource ? ne_resource_bytes(resource, &length) : NULL;
        if (!bytes || length < sizeof active_colors) return 0;
        memcpy(active_colors, bytes, sizeof active_colors);
        colors_ready = 1;
    }
    return 1;
}

void WING_WINGCREATEDC(CPU *cpu) {
    cpu->ax = allocate_context();
    cpu->sp += 4;
}

void WING_WINGRECOMMENDDIBFORMAT(CPU *cpu) {
    const uint16_t seg = argument(cpu, 2), off = argument(cpu, 0);
    cpu->ax = seg != 0;
    if (seg) {
        mem_write32(cpu, seg, off, 40);
        mem_write32(cpu, seg, off + 4, 1);
        mem_write32(cpu, seg, off + 8, UINT32_MAX);
        mem_write16(cpu, seg, off + 12, 1);
        mem_write16(cpu, seg, off + 14, 8);
        for (uint16_t i = 16; i < 40; i += 4) mem_write32(cpu, seg, off + i, 0);
    }
    cpu->sp += 8;
}

void GDI_GETSYSTEMPALETTEENTRIES(CPU *cpu) {
    const uint16_t seg = argument(cpu, 2), off = argument(cpu, 0);
    const uint16_t count = argument(cpu, 4), first = argument(cpu, 6);
    uint16_t done = 0;
    if (seg && prepare_colors()) {
        for (; done < count && first + done < 256; done++) {
            const uint16_t offset = off + done * 4;
            for (uint16_t c = 0; c < 3; c++) mem_write8(cpu, seg, offset + c, active_colors[first + done][c]);
            mem_write8(cpu, seg, offset + 3, 0);
        }
    }
    cpu->ax = done;
    cpu->sp += 14;
}

void GDI_GETSYSTEMPALETTEUSE(CPU *cpu) {
    cpu->ax = valid_context(argument(cpu, 0)) ? 1 : 0;
    cpu->sp += 6;
}

void GDI_CREATEPALETTE(CPU *cpu) {
    const uint16_t seg = argument(cpu, 2), off = argument(cpu, 0);
    cpu->ax = 0;
    if (seg && mem_read16(cpu, seg, off) == 0x300) {
        for (uint16_t p = 0; p < 32; p++) {
            if (palette_used[p]) continue;
            palette_used[p] = 1;
            cpu->ax = PALETTE_BASE + p;
            const uint16_t count = mem_read16(cpu, seg, off + 2);
            for (uint16_t i = 0; i < count && i < 256; i++)
                for (uint16_t c = 0; c < 3; c++) palettes[p][i][c] = mem_read8(cpu, seg, off + 4 + i * 4 + c);
            memcpy(active_colors, palettes[p], sizeof active_colors);
            colors_ready = 1;
            break;
        }
    }
    cpu->sp += 8;
}

void USER_SELECTPALETTE(CPU *cpu) {
    const uint16_t context = argument(cpu, 4), handle = argument(cpu, 2);
    cpu->ax = 0;
    if (valid_context(context) && ((handle >= PALETTE_BASE && handle - PALETTE_BASE < 32 && palette_used[handle - PALETTE_BASE]) || handle == 0x0F0F)) {
        uint16_t *selection = &context_palettes[context - CONTEXT_BASE];
        cpu->ax = *selection ? *selection : 0x0F0F;
        *selection = handle;
    }
    cpu->sp += 10;
}

void USER_REALIZEPALETTE(CPU *cpu) {
    const uint16_t context = argument(cpu, 0);
    cpu->ax = 0;
    if (valid_context(context)) {
        const int selection = (int)context_palettes[context - CONTEXT_BASE] - PALETTE_BASE;
        if (selection >= 0 && selection < 32 && palette_used[selection]) {
            for (int index = 0; index < 256; index++)
                if (memcmp(active_colors[index], palettes[selection][index], 3)) cpu->ax++;
            memcpy(active_colors, palettes[selection], sizeof active_colors);
            colors_ready = 1;
        }
    }
    cpu->sp += 6;
}

void WING_WINGCREATEBITMAP(CPU *cpu) {
    const uint16_t header_seg = argument(cpu, 6), header_off = argument(cpu, 4);
    const uint16_t target_seg = argument(cpu, 2), target_off = argument(cpu, 0);
    const int32_t width = (int32_t)mem_read32(cpu, header_seg, header_off + 4);
    const int32_t original_height = (int32_t)mem_read32(cpu, header_seg, header_off + 8);
    const int32_t height = original_height > 0 ? original_height : original_height >= -4096 ? -original_height : 0;
    const uint16_t depth = mem_read16(cpu, header_seg, header_off + 14);
    cpu->ax = 0;
    uint16_t selector = 0;
    if (header_seg && target_seg && width > 0 && width <= 4096 && height > 0 && height <= 4096 && depth == 8) {
        for (uint16_t i = 0; i < 128; i++) {
            IndexedBitmap *bitmap = &bitmaps[i];
            if (bitmap->selector) continue;
            const uint16_t stride = (uint16_t)((width + 3) & ~3);
            selector = inta_alloc_bitmap(cpu, (uint32_t)stride * height);
            if (!selector) break;
            bitmap->selector = selector;
            bitmap->width = (uint16_t)width;
            bitmap->height = (uint16_t)height;
            bitmap->stride = stride;
            bitmap->top_down = original_height < 0;
            bitmap->wing = 1;
            if (prepare_colors()) memcpy(bitmap->colors, active_colors, sizeof bitmap->colors);
            else for (uint16_t c = 0; c < 256; c++)
                for (uint16_t b = 0; b < 3; b++) bitmap->colors[c][b] = mem_read8(cpu, header_seg, header_off + 42 + c * 4 - b);
            cpu->ax = BITMAP_BASE + i;
            break;
        }
    }
    if (target_seg) {
        mem_write16(cpu, target_seg, target_off, 0);
        mem_write16(cpu, target_seg, target_off + 2, selector);
    }
    fprintf(stderr, "WinGCreateBitmap %ldx%ld x %u -> %04X\n", (long)width, (long)original_height, depth, cpu->ax);
    cpu->sp += 14;
}

void GDI_SELECTOBJECT(CPU *cpu) {
    const uint16_t context = argument(cpu, 2), object = argument(cpu, 0);
    cpu->ax = 0;
    if (valid_context(context)) {
        uint16_t type = 3;
        if (bitmap_for(object) || object == DEFAULT_MONO_BITMAP) type = 0;
        else if ((object >= 0x0F00 && object <= 0x0F05) || (object >= BRUSH_BASE && object - BRUSH_BASE < 128)) type = 1;
        else if ((object >= 0x0F06 && object <= 0x0F08) || (object >= PEN_BASE && object - PEN_BASE < 128)) type = 2;
        uint16_t *current = &context_objects[context - CONTEXT_BASE][type];
        cpu->ax = *current;
        *current = object;
    }
    cpu->sp += 8;
}

void GDI_DELETEOBJECT(CPU *cpu) {
    const uint16_t object = argument(cpu, 0);
    IndexedBitmap *bitmap = bitmap_for(object);
    cpu->ax = 0;
    if (bitmap) {
        inta_free_bitmap(cpu, bitmap->selector);
        bitmap->selector = 0;
        for (uint16_t i = 0; i < 128; i++) if (context_objects[i][0] == object) context_objects[i][0] = 0;
        cpu->ax = 1;
    } else if (object >= PALETTE_BASE && object - PALETTE_BASE < 32 && palette_used[object - PALETTE_BASE]) {
        palette_used[object - PALETTE_BASE] = 0;
        cpu->ax = 1;
    } else if (object >= BRUSH_BASE && object - BRUSH_BASE < 128 && brush_used[object - BRUSH_BASE]) {
        brush_used[object - BRUSH_BASE] = 0;
        cpu->ax = 1;
    } else if (object >= PEN_BASE && object - PEN_BASE < 128 && pen_used[object - PEN_BASE]) {
        pen_used[object - PEN_BASE] = 0;
        cpu->ax = 1;
    }
    cpu->sp += 6;
}

void USER_GETSYSCOLOR(CPU *cpu) {
    static const uint32_t classic[] = {
        0xC0C0C0,0x808000,0x800000,0x808080,0xC0C0C0,0xFFFFFF,0,0,0,0xFFFFFF,0xC0C0C0,0xC0C0C0,0x808080,
        0x800000,0xFFFFFF,0xC0C0C0,0x808080,0x808080,0,0xC0C0C0,0xFFFFFF,0x404040,0xDFDFDF,0,0xE1FFFF
    };
    const uint16_t index = argument(cpu, 0);
    const uint32_t value = index < sizeof classic / sizeof classic[0] ? classic[index] : 0;
    cpu->ax = (uint16_t)value;
    cpu->dx = (uint16_t)(value >> 16);
    cpu->sp += 6;
}

void GDI_CREATESOLIDBRUSH(CPU *cpu) {
    cpu->ax = 0;
    for (uint16_t i = 0; i < 128; i++) {
        if (brush_used[i]) continue;
        brush_used[i] = 1;
        brush_colors[i] = long_argument(cpu, 0);
        cpu->ax = BRUSH_BASE + i;
        break;
    }
    cpu->sp += 8;
}

void GDI_CREATEPEN(CPU *cpu) {
    cpu->ax = 0;
    if (argument(cpu, 6) == 5) cpu->ax = 0x0F08;
    else for (uint16_t i = 0; i < 128; i++) {
        if (pen_used[i]) continue;
        pen_used[i] = 1;
        pen_colors[i] = long_argument(cpu, 0);
        cpu->ax = PEN_BASE + i;
        break;
    }
    cpu->sp += 12;
}

static uint8_t *bitmap_row(CPU *cpu, const IndexedBitmap *bitmap, int row) {
    if (!bitmap->top_down) row = bitmap->height - 1 - row;
    return cpu->mem + cpu->sel_base[bitmap->selector] + (size_t)row * bitmap->stride;
}

static void rgb_for(uint32_t value, uint8_t color[3]) {
    if ((value >> 24) == 1 && prepare_colors()) memcpy(color, active_colors[value & 255], 3);
    else for (int i = 0; i < 3; i++) color[i] = (uint8_t)(value >> (8 * i));
}

static uint8_t nearest_color(IndexedBitmap *bitmap, const uint8_t color[3]) {
    uint32_t best = UINT32_MAX;
    uint8_t selected = 0;
    for (uint16_t i = 0; i < 256; i++) {
        uint32_t score = 0;
        for (int c = 0; c < 3; c++) {
            const int d = bitmap->colors[i][c] - color[c];
            score += d * d;
        }
        if (score < best) { best = score; selected = (uint8_t)i; }
        if (!score) break;
    }
    return selected;
}

static int brush_color(uint16_t brush, uint8_t color[3]) {
    static const uint8_t gray[] = {255,192,128,64,0};
    if (brush >= 0x0F00 && brush <= 0x0F04) {
        memset(color, gray[brush - 0x0F00], 3);
        return 1;
    }
    const int index = (int)brush - BRUSH_BASE;
    if (index < 0 || index >= 128 || !brush_used[index]) return 0;
    rgb_for(brush_colors[index], color);
    return 1;
}

static int fill_rectangle(CPU *cpu, uint16_t context, int left, int top, int right, int bottom,
                          const uint8_t color[3], int frame_only) {
    if (!valid_context(context)) return 0;
    const int16_t *origin = viewport_origins[context - CONTEXT_BASE];
    left += origin[0]; right += origin[0];
    top += origin[1]; bottom += origin[1];
    IndexedBitmap *bitmap = bitmap_for(context_objects[context - CONTEXT_BASE][0]);
    if (!bitmap && !context_windows[context - CONTEXT_BASE]) return 0;
    const int width = bitmap ? bitmap->width : DISPLAY_WIDTH;
    const int height = bitmap ? bitmap->height : DISPLAY_HEIGHT;
    const int min_x = left < 0 ? 0 : left, min_y = top < 0 ? 0 : top;
    const int max_x = right > width ? width : right, max_y = bottom > height ? height : bottom;
    const uint8_t index = bitmap ? nearest_color(bitmap, color) : 0;
    for (int y = min_y; y < max_y; y++) {
        uint8_t *row = bitmap ? bitmap_row(cpu, bitmap, y) : rgba_pixels + y * DISPLAY_WIDTH * 4;
        for (int x = min_x; x < max_x; x++) {
            if (frame_only && x != left && x != right - 1 && y != top && y != bottom - 1) continue;
            if (bitmap) row[x] = index;
            else { memcpy(row + x * 4, color, 3); row[x * 4 + 3] = 255; }
        }
    }
    if (!bitmap) show_frame(cpu);
    return 1;
}

static void rect_brush(CPU *cpu, int frame_only) {
    const uint16_t context = argument(cpu, 6), seg = argument(cpu, 4), off = argument(cpu, 2);
    uint8_t color[3];
    cpu->ax = seg && brush_color(argument(cpu, 0), color) && fill_rectangle(cpu, context,
        (int16_t)mem_read16(cpu, seg, off), (int16_t)mem_read16(cpu, seg, off + 2),
        (int16_t)mem_read16(cpu, seg, off + 4), (int16_t)mem_read16(cpu, seg, off + 6), color, frame_only);
    cpu->sp += 12;
}

void USER_FRAMERECT(CPU *cpu) { rect_brush(cpu, 1); }
void USER_FILLRECT(CPU *cpu) { rect_brush(cpu, 0); }

static int pen_color(uint16_t pen, uint8_t color[3]) {
    if (!pen || pen == 0x0F06 || pen == 0x0F07) {
        memset(color, pen == 0x0F06 ? 255 : 0, 3);
        return 1;
    }
    const int index = (int)pen - PEN_BASE;
    if (index < 0 || index >= 128 || !pen_used[index]) return 0;
    rgb_for(pen_colors[index], color);
    return 1;
}

void GDI_RECTANGLE(CPU *cpu) {
    const uint16_t context = argument(cpu, 8);
    const int16_t left = (int16_t)argument(cpu, 6), top = (int16_t)argument(cpu, 4);
    const int16_t right = (int16_t)argument(cpu, 2), bottom = (int16_t)argument(cpu, 0);
    cpu->ax = valid_context(context);
    if (cpu->ax) {
        const uint16_t *objects = context_objects[context - CONTEXT_BASE];
        uint8_t color[3];
        if (brush_color(objects[1] ? objects[1] : 0x0F00, color)) fill_rectangle(cpu, context, left, top, right, bottom, color, 0);
        if (pen_color(objects[2], color)) fill_rectangle(cpu, context, left, top, right, bottom, color, 1);
    }
    cpu->sp += 14;
}

typedef struct { int x, y; } DrawPoint;
typedef struct { IndexedBitmap *bitmap; int width, height; } DrawSurface;
typedef struct { uint8_t rgb[3], index; } DrawColor;

static int draw_surface(uint16_t context, DrawSurface *surface) {
    if (!valid_context(context)) return 0;
    const int dc = context - CONTEXT_BASE;
    surface->bitmap = bitmap_for(context_objects[dc][0]);
    if (!surface->bitmap && !context_windows[dc]) return 0;
    surface->width = surface->bitmap ? surface->bitmap->width : DISPLAY_WIDTH;
    surface->height = surface->bitmap ? surface->bitmap->height : DISPLAY_HEIGHT;
    return 1;
}

static void draw_span(CPU *cpu, const DrawSurface *surface, int y, int left, int right,
                      const DrawColor *color) {
    if (y < 0 || y >= surface->height) return;
    if (left < 0) left = 0;
    if (right > surface->width) right = surface->width;
    if (left >= right) return;
    if (surface->bitmap) {
        memset(bitmap_row(cpu, surface->bitmap, y) + left, color->index, (size_t)(right - left));
    } else {
        uint8_t *row = rgba_pixels + (size_t)y * DISPLAY_WIDTH * 4;
        for (int x = left; x < right; x++) {
            memcpy(row + x * 4, color->rgb, 3);
            row[x * 4 + 3] = 255;
        }
    }
}

static void draw_line(CPU *cpu, const DrawSurface *surface, DrawPoint from, DrawPoint to,
                      const DrawColor *color) {
    const int dx = to.x - from.x, dy = to.y - from.y;
    const int steep = abs(dy) > abs(dx);
    const int major = steep ? dy : dx, minor = steep ? dx : dy;
    if (!major) return;
    const int start = steep ? from.y : from.x;
    const int cross_start = steep ? from.x : from.y;
    const int limit = steep ? surface->height : surface->width;
    const int direction = major < 0 ? -1 : 1;
    const int cross_direction = minor < 0 ? -1 : 1;
    const unsigned length = (unsigned)abs(major);
    const unsigned rise = (unsigned)abs(minor);
    int first = direction > 0 ? -start : start - limit + 1;
    int end = direction > 0 ? limit - start : start + 1;
    if (first < 0) first = 0;
    if (end > (int)length) end = (int)length;
    /* Exclude the destination pixel, as Win16 LineTo does. Clip the major
       axis before iterating so off-screen guest coordinates stay cheap. */
    for (int step = first; step < end; step++) {
        const int along = start + step * direction;
        const int across = cross_start + cross_direction * (int)(((unsigned)step * rise + length / 2) / length);
        const int x = steep ? across : along;
        const int y = steep ? along : across;
        draw_span(cpu, surface, y, x, x + 1, color);
    }
}

static int draw_colors(uint16_t context, const DrawSurface *surface, DrawColor *brush, DrawColor *pen) {
    const uint16_t *objects = context_objects[context - CONTEXT_BASE];
    const int fill = brush && brush_color(objects[1] ? objects[1] : 0x0F00, brush->rgb);
    const int stroke = pen && pen_color(objects[2], pen->rgb);
    if (surface->bitmap) {
        if (fill) brush->index = nearest_color(surface->bitmap, brush->rgb);
        if (stroke) pen->index = nearest_color(surface->bitmap, pen->rgb);
    }
    return fill | (stroke << 1);
}

void GDI_MOVETO(CPU *cpu) {
    const uint16_t context = argument(cpu, 4);
    cpu->ax = cpu->dx = 0;
    if (valid_context(context)) {
        int16_t *position = pen_positions[context - CONTEXT_BASE];
        cpu->ax = (uint16_t)position[0];
        cpu->dx = (uint16_t)position[1];
        position[0] = (int16_t)argument(cpu, 2);
        position[1] = (int16_t)argument(cpu, 0);
    }
    cpu->sp += 10;
}

void GDI_LINETO(CPU *cpu) {
    const uint16_t context = argument(cpu, 4);
    DrawSurface surface;
    cpu->ax = draw_surface(context, &surface);
    if (cpu->ax) {
        const int dc = context - CONTEXT_BASE;
        int16_t *position = pen_positions[dc];
        const int16_t *origin = viewport_origins[dc];
        const int16_t x = (int16_t)argument(cpu, 2), y = (int16_t)argument(cpu, 0);
        DrawColor pen;
        if (draw_colors(context, &surface, NULL, &pen)) {
            const DrawPoint from = {position[0] + origin[0], position[1] + origin[1]};
            const DrawPoint to = {x + origin[0], y + origin[1]};
            draw_line(cpu, &surface, from, to, &pen);
            if (!surface.bitmap) show_frame(cpu);
        }
        position[0] = x;
        position[1] = y;
    }
    cpu->sp += 10;
}

static int compare_crossings(const void *a, const void *b) {
    const double first = *(const double *)a, second = *(const double *)b;
    return (first > second) - (first < second);
}

void GDI_POLYGON(CPU *cpu) {
    enum { MAX_POINTS = 1024 };
    const uint16_t context = argument(cpu, 6), selector = argument(cpu, 4), offset = argument(cpu, 2);
    const int count = (int16_t)argument(cpu, 0);
    DrawSurface surface;
    cpu->ax = 0;
    cpu->sp += 12;
    if (!selector || count < 2 || count > MAX_POINTS || !draw_surface(context, &surface)) return;
    const int16_t *origin = viewport_origins[context - CONTEXT_BASE];
    DrawPoint points[MAX_POINTS];
    int top = surface.height, bottom = 0;
    for (int i = 0; i < count; i++) {
        const uint16_t address = offset + i * 4;
        points[i].x = (int16_t)mem_read16(cpu, selector, address) + origin[0];
        points[i].y = (int16_t)mem_read16(cpu, selector, address + 2) + origin[1];
        if (points[i].y < top) top = points[i].y;
        if (points[i].y > bottom) bottom = points[i].y;
    }
    DrawColor brush, pen;
    const int colors = draw_colors(context, &surface, &brush, &pen);
    if ((colors & 1) && count >= 3) {
        double crossings[MAX_POINTS];
        if (top < 0) top = 0;
        if (bottom > surface.height) bottom = surface.height;
        for (int y = top; y < bottom; y++) {
            const double scan = y + 0.5;
            int used = 0;
            for (int i = 0, j = count - 1; i < count; j = i++) {
                const DrawPoint a = points[j], b = points[i];
                if ((a.y > scan) == (b.y > scan)) continue;
                crossings[used++] = a.x + (scan - a.y) * (b.x - a.x) / (b.y - a.y);
            }
            qsort(crossings, (size_t)used, sizeof crossings[0], compare_crossings);
            for (int i = 1; i < used; i += 2)
                draw_span(cpu, &surface, y, (int)ceil(crossings[i - 1] - 0.5),
                          (int)ceil(crossings[i] - 0.5), &brush);
        }
    }
    if (colors & 2) {
        for (int i = 0, j = count - 1; i < count; j = i++) draw_line(cpu, &surface, points[j], points[i], &pen);
    }
    cpu->ax = 1;
    if (!surface.bitmap && colors) show_frame(cpu);
}

static void ellipse_span(double center_x, double center_y, double radius_x, double radius_y,
                         int y, int *left, int *right) {
    const double relative_y = (y - center_y) / radius_y;
    const double half_width = radius_x * sqrt(fmax(0, 1 - relative_y * relative_y));
    *left = (int)ceil(center_x - half_width);
    *right = (int)floor(center_x + half_width) + 1;
}

void GDI_ELLIPSE(CPU *cpu) {
    const uint16_t context = argument(cpu, 8);
    const int left = (int16_t)argument(cpu, 6), top = (int16_t)argument(cpu, 4);
    const int right = (int16_t)argument(cpu, 2), bottom = (int16_t)argument(cpu, 0);
    DrawSurface surface;
    cpu->ax = 0;
    cpu->sp += 14;
    if (left >= right || top >= bottom || !draw_surface(context, &surface)) return;
    const int16_t *origin = viewport_origins[context - CONTEXT_BASE];
    const int first = top + origin[1], end = bottom + origin[1];
    const double center_x = (left + right - 1) * 0.5 + origin[0];
    const double center_y = (first + end - 1) * 0.5;
    const double radius_x = (right - left) * 0.5, radius_y = (bottom - top) * 0.5;
    const int min_y = first < 0 ? 0 : first, max_y = end > surface.height ? surface.height : end;
    DrawColor brush, pen;
    const int colors = draw_colors(context, &surface, &brush, &pen);
    for (int y = min_y; y < max_y && colors; y++) {
        int start, stop;
        ellipse_span(center_x, center_y, radius_x, radius_y, y, &start, &stop);
        if (colors & 1) draw_span(cpu, &surface, y, start, stop, &brush);
        if (!(colors & 2) || start >= stop) continue;
        if (y == first || y == end - 1) {
            draw_span(cpu, &surface, y, start, stop, &pen);
            continue;
        }
        int above_left, above_right, below_left, below_right;
        ellipse_span(center_x, center_y, radius_x, radius_y, y - 1, &above_left, &above_right);
        ellipse_span(center_x, center_y, radius_x, radius_y, y + 1, &below_left, &below_right);
        const int edge_left = above_left > below_left ? above_left : below_left;
        const int edge_right = above_right < below_right ? above_right : below_right;
        draw_span(cpu, &surface, y, start, edge_left > start ? edge_left : start + 1, &pen);
        draw_span(cpu, &surface, y, edge_right < stop ? edge_right : stop - 1, stop, &pen);
    }
    cpu->ax = 1;
    if (!surface.bitmap && colors) show_frame(cpu);
}

void USER_LOADBITMAP(CPU *cpu) {
    const uint16_t segment = argument(cpu, 2), id = argument(cpu, 0);
    char name[128] = "";
    if (segment) guest_string(cpu, segment, id, name, sizeof name);
    const uint16_t resource = ne_find_resource(argument(cpu, 4), 2, NULL, segment ? -1 : id, name);
    uint32_t length = 0;
    const uint8_t *image = resource ? ne_resource_bytes(resource, &length) : NULL;
    cpu->ax = 0;
    if (image && length >= 40) {
        const uint32_t header = dword(image);
        const int32_t width = (int32_t)dword(image + 4), original_height = (int32_t)dword(image + 8);
        const int32_t height = original_height >= -4096 && original_height < 0 ? -original_height : original_height;
        const uint16_t depth = word(image + 14);
        if (header >= 40 && width > 0 && width <= 4096 && height > 0 && height <= 4096 && !dword(image + 16) &&
            (depth == 1 || depth == 4 || depth == 8)) {
            uint32_t colors = dword(image + 32);
            if (!colors) colors = 1u << depth;
            const uint32_t source_stride = ((width * depth + 31) / 32) * 4;
            const uint64_t pixel_start = (uint64_t)header + colors * 4ull;
            if (colors <= 256 && pixel_start + (uint64_t)source_stride * height <= length) {
                for (uint16_t i = 0; i < 128; i++) {
                    IndexedBitmap *bitmap = &bitmaps[i];
                    if (bitmap->selector) continue;
                    const uint16_t stride = (uint16_t)((width + 3) & ~3);
                    const uint16_t selector = inta_alloc_bitmap(cpu, (uint32_t)stride * height);
                    if (!selector) break;
                    bitmap->selector = selector;
                    bitmap->width = (uint16_t)width;
                    bitmap->height = (uint16_t)height;
                    bitmap->stride = stride;
                    bitmap->top_down = original_height < 0;
                    bitmap->wing = 0;
                    memset(bitmap->colors, 0, sizeof bitmap->colors);
                    for (uint32_t j = 0; j < colors; j++) {
                        const uint8_t *palette_quad = image + header + j * 4;
                        bitmap->colors[j][0] = palette_quad[2];
                        bitmap->colors[j][1] = palette_quad[1];
                        bitmap->colors[j][2] = palette_quad[0];
                    }
                    for (int32_t row = 0; row < height; row++) {
                        uint8_t *pixels = cpu->mem + cpu->sel_base[selector] + (size_t)stride * row;
                        const uint8_t *raw = image + pixel_start + (size_t)source_stride * row;
                        for (int32_t x = 0; x < width; x++)
                            pixels[x] = depth == 8 ? raw[x] : depth == 4 ? ((raw[x / 2] >> ((x & 1) ? 0 : 4)) & 15) : ((raw[x / 8] >> (7 - (x & 7))) & 1);
                    }
                    cpu->ax = BITMAP_BASE + i;
                    fprintf(stderr, "Loaded original bitmap %u: %ldx%ld\n", id, (long)width, (long)height);
                    break;
                }
            }
        }
    }
    cpu->sp += 10;
}

void GDI_GETOBJECT(CPU *cpu) {
    const uint16_t segment = argument(cpu, 2), offset = argument(cpu, 0), length = argument(cpu, 4);
    const IndexedBitmap *bitmap = bitmap_for(argument(cpu, 6));
    cpu->ax = 0;
    if (segment && bitmap && length >= 14) {
        const uint16_t values[] = {0,bitmap->width,bitmap->height,bitmap->stride,0x0801,0,bitmap->selector};
        for (uint16_t i = 0; i < 7; i++) mem_write16(cpu, segment, offset + 2 * i, values[i]);
        cpu->ax = 14;
    }
    cpu->sp += 12;
}

EM_JS(void, present_shelf_pixels, (const uint8_t *pixels, uint16_t width, uint16_t height), {
    Module.onShelfPixels?.(HEAPU8.subarray(pixels, pixels + width * height * 4), width, height);
});

static void copy_shelf_pixels(CPU *cpu, const IndexedBitmap *source) {
    const int new_surface = shelf_bitmap_selector != source->selector;
    int changed = new_surface || memcmp(shelf_palette, source->colors, sizeof shelf_palette);
    shelf_bitmap_selector = source->selector;
    memcpy(shelf_palette, source->colors, sizeof shelf_palette);
    for (int y = 0; y < SHELF_BITMAP_HEIGHT; y++) {
        const uint8_t *source_row = bitmap_row(cpu, source, y);
        uint8_t *known = shelf_indexes + y * SHELF_BITMAP_WIDTH;
        if (memcmp(known, source_row, SHELF_BITMAP_WIDTH)) {
            memcpy(known, source_row, SHELF_BITMAP_WIDTH);
            changed = 1;
        }
    }
    if (!changed) return;
    for (int y = 0; y < SHELF_BITMAP_HEIGHT; y++) for (int x = 0; x < SHELF_BITMAP_WIDTH - 1; x++) {
        const uint8_t shade = shelf_indexes[y * SHELF_BITMAP_WIDTH + x];
        uint8_t *pixel = shelf_rgba + 4 * (y * (SHELF_BITMAP_WIDTH - 1) + x);
        memcpy(pixel, shelf_palette[shade], 3);
        pixel[3] = 255;
    }
    present_shelf_pixels(shelf_rgba, SHELF_BITMAP_WIDTH - 1, SHELF_BITMAP_HEIGHT);
}

static int stretch_bitmap(CPU *cpu, uint16_t destination, int x, int y, int width, int height,
                          uint16_t source, int sx, int sy, int sw, int sh, uint32_t rop) {
    if (!valid_context(source) || !valid_context(destination) || !width || !height || !sw || !sh) return 0;
    IndexedBitmap *src = bitmap_for(context_objects[source - CONTEXT_BASE][0]);
    IndexedBitmap *dst = bitmap_for(context_objects[destination - CONTEXT_BASE][0]);
    if ((!src && !context_windows[source - CONTEXT_BASE]) || (!dst && !context_windows[destination - CONTEXT_BASE])) return 0;
    x += viewport_origins[destination - CONTEXT_BASE][0];
    y += viewport_origins[destination - CONTEXT_BASE][1];
    sx += viewport_origins[source - CONTEXT_BASE][0];
    sy += viewport_origins[source - CONTEXT_BASE][1];
    const int reverse_x = width < 0, reverse_y = height < 0;
    if (reverse_x) { width = -width; x -= width - 1; }
    if (reverse_y) { height = -height; y -= height - 1; }
    static unsigned surface_traces;
    if (surface_traces++ < 90) fprintf(stderr,
        "Surface copy %08lX %u/%ux%u (%d,%d %dx%d) to %u/%ux%u (%d,%d %dx%d)\n", (unsigned long)rop,
        context_windows[source - CONTEXT_BASE], src ? src->width : 0, src ? src->height : 0, sx, sy, sw, sh,
        context_windows[destination - CONTEXT_BASE], dst ? dst->width : 0, dst ? dst->height : 0, x, y, width, height);
    int bound_width = dst ? dst->width : DISPLAY_WIDTH;
    int bound_height = dst ? dst->height : DISPLAY_HEIGHT;
    const int source_width = src ? src->width : DISPLAY_WIDTH;
    const int source_height = src ? src->height : DISPLAY_HEIGHT;
    const int source_stride = src ? src->stride : DISPLAY_WIDTH * 4;
    const int desktop = desktop_mode(cpu);
    const int clean_capture = desktop && !src && dst &&
        (context_windows[source - CONTEXT_BASE] == playpen_surface || context_windows[source - CONTEXT_BASE] == DESKTOP_HANDLE);
    /* The dedicated original shelf bitmap already contains all shelf controls and stock toys.
       Split its backdrop blits from the cat and loose objects. Leave the initialization copy alone. */
    const int shelf_backdrop = desktop && split_shelf && src && dst && src != dst &&
        src->width == SHELF_BITMAP_WIDTH && src->height == SHELF_BITMAP_HEIGHT &&
        dst->width == MAX_DISPLAY_WIDTH && dst->height == MAX_DISPLAY_HEIGHT &&
        !(sx == 0 && sy == 0 && sw == SHELF_BITMAP_WIDTH && sh == SHELF_BITMAP_HEIGHT);
    if (shelf_backdrop) copy_shelf_pixels(cpu, src);
    int left = x < 0 ? 0 : x, top = y < 0 ? 0 : y;
    int right = x + width > bound_width ? bound_width : x + width;
    int bottom = y + height > bound_height ? bound_height : y + height;
    if (right <= left || bottom <= top) return 1;
    uint8_t *copy = NULL;
    if (src == dst) {
        copy = malloc((size_t)source_stride * source_height);
        if (!copy) return 0;
        for (int i = 0; i < source_height; i++) {
            const uint8_t *row = src ? bitmap_row(cpu, src, i) : rgba_pixels + (size_t)i * source_stride;
            memcpy(copy + (size_t)i * source_stride, row, source_stride);
        }
    }
    /* A desktop capture can repeat a palette color for thousands of pixels. */
    uint32_t rgb_keys[512] = {0};
    uint8_t rgb_indexes[512];
    for (int j = top; j < bottom; j++) {
        const int row_offset = reverse_y ? height - 1 - (j - y) : j - y;
        const int source_row = sy + row_offset * sh / height;
        if (source_row < 0 || source_row >= source_height) continue;
        const uint8_t *row = copy ? copy + (size_t)source_row * source_stride
            : src ? bitmap_row(cpu, src, source_row) : rgba_pixels + (size_t)source_row * source_stride;
        uint8_t *target = dst ? bitmap_row(cpu, dst, j) : rgba_pixels + j * DISPLAY_WIDTH * 4;
        for (int i = left; i < right; i++) {
            const int col_offset = reverse_x ? width - 1 - (i - x) : i - x;
            const int source_col = sx + col_offset * sw / width;
            if (source_col < 0 || source_col >= source_width) continue;
            if (clean_capture || shelf_backdrop) { target[i] = DESKTOP_BACKGROUND_INDEX; continue; }
            const uint8_t *rgb = src ? src->colors[row[source_col]] : row + source_col * 4;
            const int paint = rop == 0x00EE0086u && (!src || !src->wing);
            if (!dst) {
                if (paint) for (int channel = 0; channel < 3; channel++) target[i * 4 + channel] |= rgb[channel];
                else memcpy(target + i * 4, rgb, 3);
                target[i * 4 + 3] = src ? (desktop && row[source_col] == DESKTOP_BACKGROUND_INDEX ? 0 : 255) : rgb[3];
            } else if (src) target[i] = paint ? target[i] | row[source_col] : row[source_col];
            else {
                const uint32_t key = 1u + rgb[0] + ((uint32_t)rgb[1] << 8) + ((uint32_t)rgb[2] << 16);
                const size_t slot = (key * 2654435761u) >> 23;
                if (rgb_keys[slot] != key) {
                    rgb_keys[slot] = key;
                    rgb_indexes[slot] = nearest_color(dst, rgb);
                }
                target[i] = paint ? target[i] | rgb_indexes[slot] : rgb_indexes[slot];
            }
        }
    }
    free(copy);
    if (!dst) show_frame(cpu);
    return 1;
}

void WING_WINGSTRETCHBLT(CPU *cpu) {
    cpu->ax = stretch_bitmap(cpu, argument(cpu, 18), (int16_t)argument(cpu, 16), (int16_t)argument(cpu, 14),
        (int16_t)argument(cpu, 12), (int16_t)argument(cpu, 10), argument(cpu, 8), (int16_t)argument(cpu, 6),
        (int16_t)argument(cpu, 4), (int16_t)argument(cpu, 2), (int16_t)argument(cpu, 0), 0x00CC0020u);
    cpu->sp += 24;
}

void GDI_CREATECOMPATIBLEDC(CPU *cpu) {
    const uint16_t context = argument(cpu, 0);
    cpu->ax = !context || valid_context(context) ? allocate_context() : 0;
    if (cpu->ax) context_objects[cpu->ax - CONTEXT_BASE][0] = DEFAULT_MONO_BITMAP;
    cpu->sp += 6;
}

void GDI_CREATECOMPATIBLEBITMAP(CPU *cpu) {
    const uint16_t context = argument(cpu, 4), width = argument(cpu, 2), height = argument(cpu, 0);
    cpu->ax = 0;
    if (valid_context(context) && width && width <= 2048 && height && height <= 2048 && prepare_colors()) {
        const uint16_t stride = (width + 3u) & ~3u;
        for (uint16_t index = 0; index < 128; index++) {
            IndexedBitmap *bitmap = &bitmaps[index];
            if (bitmap->selector) continue;
            uint16_t selector = inta_alloc_bitmap(cpu, (uint32_t)stride * height);
            if (!selector) break;
            *bitmap = (IndexedBitmap){.selector = selector, .width = width, .height = height, .stride = stride, .top_down = 1};
            memcpy(bitmap->colors, active_colors, sizeof bitmap->colors);
            cpu->ax = BITMAP_BASE + index;
            break;
        }
    }
    fprintf(stderr, "Desktop compatible bitmap context %04X %ux%u -> %04X\n", context, width, height, cpu->ax);
    cpu->sp += 10;
}

void GDI_GETDIBITS(CPU *cpu) {
    IndexedBitmap *bitmap = bitmap_for(argument(cpu, 14));
    const uint16_t start = argument(cpu, 12), lines = argument(cpu, 10), bits_seg = argument(cpu, 8);
    const uint16_t bits_off = argument(cpu, 6), info_seg = argument(cpu, 4), info_off = argument(cpu, 2), usage = argument(cpu, 0);
    cpu->ax = 0;
    cpu->sp += 22;
    if (!bitmap || !info_seg || usage > 1 || start >= bitmap->height) return;
    const uint32_t position = seg_off(cpu, info_seg, info_off);
    if (position > cpu->mem_size || cpu->mem_size - position < 40) return;
    uint16_t depth = mem_read16(cpu, info_seg, info_off + 14);
    if (!depth) depth = 8;
    if (depth != 8 && depth != 24) return;
    const int top_down = (int32_t)mem_read32(cpu, info_seg, info_off + 8) < 0;
    const uint32_t stride = ((uint32_t)bitmap->width * (depth / 8) + 3u) & ~3u;
    const uint16_t count = lines < bitmap->height - start ? lines : bitmap->height - start;
    mem_write32(cpu, info_seg, info_off, 40);
    mem_write32(cpu, info_seg, info_off + 4, bitmap->width);
    mem_write32(cpu, info_seg, info_off + 8, top_down ? (uint32_t)-(int32_t)bitmap->height : bitmap->height);
    mem_write16(cpu, info_seg, info_off + 12, 1);
    mem_write16(cpu, info_seg, info_off + 14, depth);
    mem_write32(cpu, info_seg, info_off + 16, 0);
    mem_write32(cpu, info_seg, info_off + 20, stride * bitmap->height);
    if (depth == 8 && cpu->mem_size - position >= 40u + 256u * (usage ? 2 : 4)) {
        for (uint16_t color = 0; color < 256; color++) {
            if (usage) mem_write16(cpu, info_seg, info_off + 40 + color * 2, color);
            else {
                const uint8_t *rgb = bitmap->colors[color];
                mem_write32(cpu, info_seg, info_off + 40 + color * 4,
                    rgb[2] | ((uint32_t)rgb[1] << 8) | ((uint32_t)rgb[0] << 16));
            }
        }
    }
    if (!bits_seg) { cpu->ax = 1; return; }
    const uint32_t available = inta_allocation_size(bits_seg);
    const uint32_t linear = seg_off(cpu, bits_seg, bits_off);
    const uint32_t needed = stride * count;
    if (available <= bits_off || needed > available - bits_off || linear > cpu->mem_size || needed > cpu->mem_size - linear) return;
    for (uint16_t row = 0; row < count; row++) {
        const uint16_t y = top_down ? start + row : bitmap->height - 1 - (start + row);
        const uint8_t *source = bitmap_row(cpu, bitmap, y);
        uint8_t *target = cpu->mem + linear + (size_t)stride * row;
        memset(target, 0, stride);
        if (depth == 8) memcpy(target, source, bitmap->width);
        else for (uint16_t x = 0; x < bitmap->width; x++) {
            const uint8_t *rgb = bitmap->colors[source[x]];
            target[x * 3] = rgb[2];
            target[x * 3 + 1] = rgb[1];
            target[x * 3 + 2] = rgb[0];
        }
    }
    cpu->ax = count;
}

void GDI_BITBLT(CPU *cpu) {
    const uint32_t rop = long_argument(cpu, 0);
    const int16_t width = (int16_t)argument(cpu, 12), height = (int16_t)argument(cpu, 10);
    cpu->ax = (rop == 0x00CC0020u || rop == 0x00EE0086u) && stretch_bitmap(cpu, argument(cpu, 18), (int16_t)argument(cpu, 16),
        (int16_t)argument(cpu, 14), width, height, argument(cpu, 8), (int16_t)argument(cpu, 6),
        (int16_t)argument(cpu, 4), width, height, rop);
    cpu->sp += 24;
}

void GDI_STRETCHBLT(CPU *cpu) {
    const uint32_t rop = long_argument(cpu, 0);
    cpu->ax = (rop == 0x00CC0020u || rop == 0x00EE0086u) && stretch_bitmap(cpu, argument(cpu, 22), (int16_t)argument(cpu, 20),
        (int16_t)argument(cpu, 18), (int16_t)argument(cpu, 16), (int16_t)argument(cpu, 14),
        argument(cpu, 12), (int16_t)argument(cpu, 10), (int16_t)argument(cpu, 8),
        (int16_t)argument(cpu, 6), (int16_t)argument(cpu, 4), rop);
    cpu->sp += 28;
}

void GDI_CREATEIC(CPU *cpu) {
    char driver[32] = "";
    if (argument(cpu, 14)) guest_string(cpu, argument(cpu, 14), argument(cpu, 12), driver, sizeof driver);
    cpu->ax = !strcasecmp(driver, "DISPLAY") ? allocate_context() : 0;
    cpu->sp += 20;
}

void GDI_GETDEVICECAPS(CPU *cpu) {
    const uint16_t index = argument(cpu, 0);
    cpu->ax = 0;
    if (valid_context(argument(cpu, 2))) {
        switch (index) {
        case 8: cpu->ax = DISPLAY_WIDTH; break;
        case 10: cpu->ax = DISPLAY_HEIGHT; break;
        case 12: cpu->ax = 8; break;
        case 14: cpu->ax = 1; break;
        case 24: case 104: cpu->ax = DISPLAY_COLORS; break;
        case 38: cpu->ax = 0x0100; break;
        }
    }
    cpu->sp += 8;
}

void GDI_GETTEXTEXTENT(CPU *cpu) {
    const uint16_t count = argument(cpu, 0), off = argument(cpu, 2), seg = argument(cpu, 4);
    const uint32_t location = seg_off(cpu, seg, off);
    uint32_t result = 0;
    if (seg && location < cpu->mem_size && count <= cpu->mem_size - location && valid_context(argument(cpu, 6)))
        result = measure_text(cpu->mem + location, count);
    cpu->ax = (uint16_t)result;
    cpu->dx = (uint16_t)(result >> 16);
    cpu->sp += 12;
}

static void set_color(CPU *cpu, uint32_t *colors) {
    const uint16_t context = argument(cpu, 4);
    uint32_t old = UINT32_MAX;
    if (valid_context(context)) {
        old = colors[context - CONTEXT_BASE];
        colors[context - CONTEXT_BASE] = long_argument(cpu, 0);
    }
    cpu->ax = (uint16_t)old;
    cpu->dx = (uint16_t)(old >> 16);
    cpu->sp += 10;
}

void GDI_SETTEXTCOLOR(CPU *cpu) { set_color(cpu, text_colors); }
void GDI_SETBKCOLOR(CPU *cpu) { set_color(cpu, background_colors); }

void GDI_SETBKMODE(CPU *cpu) {
    const uint16_t context = argument(cpu, 2), mode = argument(cpu, 0);
    cpu->ax = 0;
    if (valid_context(context) && (mode == 1 || mode == 2)) {
        cpu->ax = background_modes[context - CONTEXT_BASE];
        background_modes[context - CONTEXT_BASE] = mode;
    }
    cpu->sp += 8;
}

void GDI_SETVIEWPORTORGEX(CPU *cpu) {
    const uint16_t context = argument(cpu, 8), seg = argument(cpu, 2), off = argument(cpu, 0);
    cpu->ax = valid_context(context);
    if (cpu->ax) {
        int16_t *origin = viewport_origins[context - CONTEXT_BASE];
        if (seg) {
            mem_write16(cpu, seg, off, (uint16_t)origin[0]);
            mem_write16(cpu, seg, off + 2, (uint16_t)origin[1]);
        }
        origin[0] = (int16_t)argument(cpu, 6);
        origin[1] = (int16_t)argument(cpu, 4);
    }
    cpu->sp += 14;
}

static int draw_text(CPU *cpu, uint16_t context, const uint8_t *text, uint16_t length, int x, int y) {
    if (!valid_context(context) || !length) return 0;
    const uint32_t metrics = measure_text(text, length);
    const uint16_t width = (uint16_t)metrics, height = (uint16_t)(metrics >> 16);
    if (!width || width > 4096 || !height || height > 64) return 0;
    uint8_t *alpha = malloc((size_t)width * height);
    if (!alpha) return 0;
    if (!text_mask(text, length, alpha, width, height)) { free(alpha); return 0; }
    const int index = context - CONTEXT_BASE;
    x += viewport_origins[index][0];
    y += viewport_origins[index][1];
    IndexedBitmap *bitmap = bitmap_for(context_objects[index][0]);
    if (!bitmap && !context_windows[index]) { free(alpha); return 0; }
    uint8_t fg[3], bg[3];
    rgb_for(text_colors[index], fg);
    rgb_for(background_colors[index], bg);
    const uint8_t fg_index = bitmap ? nearest_color(bitmap, fg) : 0, bg_index = bitmap ? nearest_color(bitmap, bg) : 0;
    const int bound_width = bitmap ? bitmap->width : DISPLAY_WIDTH, bound_height = bitmap ? bitmap->height : DISPLAY_HEIGHT;
    for (int row = 0; row < height; row++) {
        const int target_y = row + y;
        if (target_y < 0 || target_y >= bound_height) continue;
        uint8_t *target = bitmap ? bitmap_row(cpu, bitmap, target_y) : rgba_pixels + target_y * DISPLAY_WIDTH * 4;
        for (int column = 0; column < width; column++) {
            const int target_x = column + x;
            if (target_x < 0 || target_x >= bound_width) continue;
            const int opaque = alpha[row * width + column] >= 128;
            if (!opaque && background_modes[index] == 1) continue;
            if (bitmap) target[target_x] = opaque ? fg_index : bg_index;
            else { memcpy(target + target_x * 4, opaque ? fg : bg, 3); target[target_x * 4 + 3] = 255; }
        }
    }
    free(alpha);
    if (!bitmap) show_frame(cpu);
    return 1;
}

void GDI_TEXTOUT(CPU *cpu) {
    const uint16_t count = argument(cpu, 0), off = argument(cpu, 2), seg = argument(cpu, 4);
    const uint32_t location = seg_off(cpu, seg, off);
    cpu->ax = seg && location < cpu->mem_size && count <= cpu->mem_size - location && draw_text(cpu, argument(cpu, 10),
        cpu->mem + location, count, (int16_t)argument(cpu, 8), (int16_t)argument(cpu, 6));
    cpu->sp += 16;
}

void USER_DRAWTEXT(CPU *cpu) {
    const uint16_t flags = argument(cpu, 0), rect_off = argument(cpu, 2), rect_seg = argument(cpu, 4);
    const int16_t size = (int16_t)argument(cpu, 6);
    const uint16_t text_off = argument(cpu, 8), text_seg = argument(cpu, 10), context = argument(cpu, 12);
    cpu->ax = 0;
    if (rect_seg && text_seg && valid_context(context) && size) {
        const int left = (int16_t)mem_read16(cpu, rect_seg, rect_off);
        const int top = (int16_t)mem_read16(cpu, rect_seg, rect_off + 2);
        const int right = (int16_t)mem_read16(cpu, rect_seg, rect_off + 4);
        const int bottom = (int16_t)mem_read16(cpu, rect_seg, rect_off + 6);
        uint8_t text[512];
        uint16_t count = 0;
        for (uint16_t i = 0; i < sizeof text - 1 && (size < 0 || i < size); i++) {
            uint8_t letter = mem_read8(cpu, text_seg, text_off + i);
            if (!letter) break;
            if (letter == '&' && !(flags & 0x0800)) {
                if (mem_read8(cpu, text_seg, text_off + i + 1) != '&') continue;
                i++;
            }
            text[count++] = letter;
        }
        const uint32_t metrics = count ? measure_text(text, count) : 0;
        const int width = (uint16_t)metrics, height = (uint16_t)(metrics >> 16);
        if (flags & 0x0400) {
            mem_write16(cpu, rect_seg, rect_off + 4, (uint16_t)(left + width));
            mem_write16(cpu, rect_seg, rect_off + 6, (uint16_t)(top + height));
            cpu->ax = (uint16_t)height;
        } else if (width && height) {
            const int x = flags & 1 ? (left + right - width) / 2 : flags & 2 ? right - width : left;
            const int y = flags & 4 ? (top + bottom - height) / 2 : flags & 8 ? bottom - height : top;
            if (draw_text(cpu, context, text, count, x, y)) cpu->ax = (uint16_t)height;
        }
    }
    cpu->sp += 18;
}

void GDI_DELETEDC(CPU *cpu) {
    const uint16_t handle = argument(cpu, 0);
    cpu->ax = valid_context(handle);
    if (cpu->ax) display_contexts[handle - CONTEXT_BASE] = 0;
    cpu->sp += 6;
}

void GDI_GETSTOCKOBJECT(CPU *cpu) {
    const uint16_t index = argument(cpu, 0);
    /* Stable identities for Win16 standard brushes, pens, fonts, and palette. */
    cpu->ax = index <= 17 && index != 9 ? 0x0F00 + index : 0;
    cpu->sp += 6;
}

void USER_GETDC(CPU *cpu) {
    const uint16_t handle = argument(cpu, 0);
    cpu->ax = handle <= window_count || handle == DESKTOP_HANDLE ? allocate_context() : 0;
    if (cpu->ax) context_windows[cpu->ax - CONTEXT_BASE] = handle ? handle : playpen_surface ? playpen_surface : DESKTOP_HANDLE;
    cpu->sp += 6;
}

void USER_GETDESKTOPWINDOW(CPU *cpu) {
    cpu->ax = DESKTOP_HANDLE;
    cpu->sp += 4;
}

void USER_GETACTIVEWINDOW(CPU *cpu) {
    cpu->ax = FOREGROUND_HANDLE;
    cpu->sp += 4;
}

void USER_RELEASEDC(CPU *cpu) {
    const uint16_t handle = argument(cpu, 0);
    cpu->ax = valid_context(handle);
    if (cpu->ax) display_contexts[handle - CONTEXT_BASE] = 0;
    cpu->sp += 8;
}

void USER_GETTICKCOUNT(CPU *cpu) {
    struct timespec time;
    if (clock_gettime(CLOCK_MONOTONIC, &time)) abort();
    const uint32_t ms = (uint32_t)((uint64_t)time.tv_sec * 1000 + time.tv_nsec / 1000000);
    cpu->ax = (uint16_t)ms;
    cpu->dx = (uint16_t)(ms >> 16);
    cpu->sp += 4;
}

void USER_GETCURRENTTIME(CPU *cpu) { USER_GETTICKCOUNT(cpu); }
void MMSYSTEM_TIMEGETTIME(CPU *cpu) { USER_GETTICKCOUNT(cpu); }

void MMSYSTEM_TIMEGETDEVCAPS(CPU *cpu) {
    const uint16_t seg = argument(cpu, 4), off = argument(cpu, 2), size = argument(cpu, 0);
    cpu->ax = 97;
    if (seg && size >= 4) {
        mem_write16(cpu, seg, off, 4);
        mem_write16(cpu, seg, off + 2, UINT16_MAX);
        cpu->ax = 0;
    }
    cpu->sp += 10;
}

void USER_REGISTERCLASS(CPU *cpu) {
    const uint16_t seg = argument(cpu, 2), off = argument(cpu, 0);
    const uint16_t name_seg = mem_read16(cpu, seg, off + 24);
    const uint16_t name_off = mem_read16(cpu, seg, off + 22);
    cpu->ax = 0;
    if (name_seg && class_count < 128) {
        WindowClass *window_class = &window_classes[class_count];
        guest_string(cpu, name_seg, name_off, window_class->name, sizeof window_class->name);
        window_class->segment = mem_read16(cpu, seg, off + 4);
        window_class->offset = mem_read16(cpu, seg, off + 2);
        window_class->instance = mem_read16(cpu, seg, off + 10);
        window_class->icon = mem_read16(cpu, seg, off + 12);
        window_class->cursor = mem_read16(cpu, seg, off + 14);
        if (window_class->name[0] && window_class->segment)
            cpu->ax = 0xC000 + ++class_count;
    }
    cpu->sp += 8;
}

void USER_UNREGISTERCLASS(CPU *cpu) {
    const uint16_t instance = argument(cpu, 0), name_off = argument(cpu, 2), name_seg = argument(cpu, 4);
    char name[64] = "";
    if (name_seg) guest_string(cpu, name_seg, name_off, name, sizeof name);
    cpu->ax = 0;
    for (uint16_t index = 0; index < class_count; index++) {
        WindowClass *window_class = &window_classes[index];
        if (!window_class->name[0] || window_class->instance != instance) continue;
        if (name_seg ? strcasecmp(window_class->name, name) != 0 : name_off != 0xC001u + index) continue;
        uint16_t window = 0;
        while (window < window_count && windows[window].window_class != window_class) window++;
        if (window != window_count) break;
        memset(window_class, 0, sizeof *window_class);
        while (class_count && !window_classes[class_count - 1].name[0]) class_count--;
        cpu->ax = 1;
        break;
    }
    cpu->sp += 10;
}

void USER_SETCLASSWORD(CPU *cpu) {
    const uint16_t handle = argument(cpu, 4);
    const int16_t index = (int16_t)argument(cpu, 2);
    cpu->ax = 0;
    if (handle && handle <= window_count) {
        WindowClass *class = windows[handle - 1].window_class;
        uint16_t *word = !class ? NULL : index == -14 ? &class->icon : index == -12 ? &class->cursor : NULL;
        if (word) {
            cpu->ax = *word;
            *word = argument(cpu, 0);
        }
    }
    cpu->sp += 10;
}

void USER_CREATEWINDOW(CPU *cpu) {
    char name[64] = "";
    if (argument(cpu, 28))
        guest_string(cpu, argument(cpu, 28), argument(cpu, 26), name, sizeof name);
    cpu->ax = 0;
    if (window_count < 128) {
        for (uint16_t i = 0; i < class_count; i++) {
            WindowClass *window_class = &window_classes[i];
            if (strcmp(window_class->name, name)) continue;
            Window *window = &windows[window_count];
            if (argument(cpu, 24))
                guest_string(cpu, argument(cpu, 24), argument(cpu, 22), window->title, sizeof window->title);
            window->window_class = window_class;
            window->style = long_argument(cpu, 18);
            window->visible = (window->style & 0x10000000u) != 0;
            window->dirty = 1;
            window->x = (int16_t)argument(cpu, 16);
            window->y = (int16_t)argument(cpu, 14);
            window->width = (int16_t)argument(cpu, 12);
            window->height = (int16_t)argument(cpu, 10);
            if (window->x == INT16_MIN) window->x = 0;
            if (window->y == INT16_MIN) window->y = 0;
            if (window->width <= 0) window->width = DISPLAY_WIDTH;
            if (window->height <= 0) window->height = DISPLAY_HEIGHT;
            window->parent = argument(cpu, 8);
            window->menu = argument(cpu, 6);
            window->instance = argument(cpu, 4);
            window->parameter = long_argument(cpu, 0);
            cpu->ax = ++window_count;
            if (!application_window) application_window = cpu->ax;
            else if (!playpen_surface && (window->style & 0xC0000000u) == 0x80000000u) {
                playpen_surface = cpu->ax;
                window->parent = application_window;
                window->style = 0x50000000u;
                window->visible = 1;
            }
            if (cpu->ax == application_window || cpu->ax == playpen_surface) {
                window->x = window->y = 0;
                window->width = DISPLAY_WIDTH;
                window->height = DISPLAY_HEIGHT;
            }
            fprintf(stderr, "Created window %u (%s: %s)\n", cpu->ax, name, window->title);
            break;
        }
    }
    cpu->sp += 34;
}

void USER_GETWINDOWRECT(CPU *cpu) {
    const uint16_t handle = argument(cpu, 4), seg = argument(cpu, 2), off = argument(cpu, 0);
    cpu->ax = 0;
    if (handle == FOREGROUND_HANDLE && seg) {
        for (uint16_t offset = 0; offset < 8; offset += 2) mem_write16(cpu, seg, off + offset, 0);
        cpu->ax = 1;
    } else if (!recomp_game.real_windows && seg) {
        mem_write16(cpu, seg, off, 0);
        mem_write16(cpu, seg, off + 2, 0);
        mem_write16(cpu, seg, off + 4, DISPLAY_WIDTH);
        mem_write16(cpu, seg, off + 6, DISPLAY_HEIGHT);
        cpu->ax = 1;
    } else if (handle && handle <= window_count && seg) {
        const Window *window = &windows[handle - 1];
        mem_write16(cpu, seg, off, (uint16_t)window->x);
        mem_write16(cpu, seg, off + 2, (uint16_t)window->y);
        mem_write16(cpu, seg, off + 4, (uint16_t)(window->x + window->width));
        mem_write16(cpu, seg, off + 6, (uint16_t)(window->y + window->height));
        cpu->ax = 1;
    } else if (handle == DESKTOP_HANDLE && seg) {
        mem_write16(cpu, seg, off, 0);
        mem_write16(cpu, seg, off + 2, 0);
        mem_write16(cpu, seg, off + 4, DISPLAY_WIDTH);
        mem_write16(cpu, seg, off + 6, DISPLAY_HEIGHT);
        cpu->ax = 1;
    }
    cpu->sp += 10;
}

void USER_GETWINDOWWORD(CPU *cpu) {
    const uint16_t handle = argument(cpu, 2);
    const int16_t index = (int16_t)argument(cpu, 0);
    cpu->ax = 0;
    if (handle && handle <= window_count && windows[handle - 1].window_class) {
        if (index == -6) cpu->ax = windows[handle - 1].instance;
        if (index == -8) cpu->ax = windows[handle - 1].parent;
    } else if (index == -12) {
        const DialogControl *control = control_for_handle(handle);
        if (control) cpu->ax = control->id;
    }
    cpu->sp += 8;
}

void USER_BRINGWINDOWTOTOP(CPU *cpu) {
    const uint16_t handle = argument(cpu, 0);
    cpu->ax = handle && handle <= window_count && windows[handle - 1].window_class;
    if (cpu->ax) windows[handle - 1].dirty = 1;
    cpu->sp += 6;
}

void USER_SETWINDOWTEXT(CPU *cpu) {
    const uint16_t handle = argument(cpu, 4), seg = argument(cpu, 2), off = argument(cpu, 0);
    cpu->ax = handle && handle <= window_count;
    if (cpu->ax) {
        Window *window = &windows[handle - 1];
        if (seg) guest_string(cpu, seg, off, window->title, sizeof window->title);
        else window->title[0] = 0;
    }
    cpu->sp += 10;
}

void USER_SHOWWINDOW(CPU *cpu) {
    const uint16_t handle = argument(cpu, 2), mode = argument(cpu, 0);
    cpu->ax = 0;
    if (handle && handle <= window_count) {
        Window *window = &windows[handle - 1];
        cpu->ax = window->visible;
        window->visible = mode != 0;
    }
    cpu->sp += 8;
}

void USER_GETWINDOWPLACEMENT(CPU *cpu) {
    const uint16_t handle = argument(cpu, 4), seg = argument(cpu, 2), off = argument(cpu, 0);
    cpu->ax = 0;
    if (handle && handle <= window_count && windows[handle - 1].window_class &&
        seg && mem_read16(cpu, seg, off) == 22) {
        const Window *window = &windows[handle - 1];
        enum { WS_MINIMIZE = 0x20000000u, WS_MAXIMIZE = 0x01000000u };
        uint16_t show = window->visible ? 1 : 0;
        if (show && (window->style & WS_MINIMIZE)) show = 2;
        if (show && (window->style & WS_MAXIMIZE)) show = 3;
        mem_write16(cpu, seg, off + 2, 0);
        mem_write16(cpu, seg, off + 4, show);
        for (uint16_t i = 6; i <= 12; i += 2) mem_write16(cpu, seg, off + i, UINT16_MAX);
        mem_write16(cpu, seg, off + 14, window->x);
        mem_write16(cpu, seg, off + 16, window->y);
        mem_write16(cpu, seg, off + 18, window->x + window->width);
        mem_write16(cpu, seg, off + 20, window->y + window->height);
        cpu->ax = 1;
    }
    cpu->sp += 10;
}

void USER_UPDATEWINDOW(CPU *cpu) {
    const uint16_t handle = argument(cpu, 0);
    cpu->ax = handle && handle <= window_count;
    if (cpu->ax && windows[handle - 1].dirty) {
        windows[handle - 1].dirty = 0;
        call_window(cpu, handle, 0x000F, 0, 0);
    }
    cpu->sp += 6;
}

void USER_INVALIDATERECT(CPU *cpu) {
    const uint16_t handle = argument(cpu, 6);
    cpu->ax = handle && handle <= window_count;
    if (cpu->ax) windows[handle - 1].dirty = 1;
    cpu->sp += 12;
}

void USER_REDRAWWINDOW(CPU *cpu) {
    const uint16_t handle = argument(cpu, 8), flags = argument(cpu, 0);
    cpu->ax = 0;
    if (desktop_mode(cpu) && (!handle || handle == DESKTOP_HANDLE || handle == FOREGROUND_HANDLE || handle == playpen_surface)) {
        memset(rgba_pixels, 0, sizeof rgba_pixels);
        show_frame(cpu);
        cpu->ax = 1;
    } else if (handle && handle <= window_count && windows[handle - 1].window_class) {
        Window *window = &windows[handle - 1];
        if (flags & 1) window->dirty = 1;
        if ((flags & 0x0100) && window->dirty && window->visible) {
            window->dirty = 0;
            call_window(cpu, handle, 0x000F, 0, 0);
        }
        cpu->ax = 1;
    }
    cpu->sp += 14;
}

void USER_BEGINPAINT(CPU *cpu) {
    const uint16_t handle = argument(cpu, 4), seg = argument(cpu, 2), off = argument(cpu, 0);
    cpu->ax = 0;
    if (handle && handle <= window_count && seg) {
        const Window *window = &windows[handle - 1];
        cpu->ax = allocate_context();
        if (cpu->ax) context_windows[cpu->ax - CONTEXT_BASE] = handle;
        const uint16_t paint[] = {cpu->ax, 0, 0, 0, (uint16_t)window->width, (uint16_t)window->height};
        for (uint16_t i = 0; i < 16; i++)
            mem_write16(cpu, seg, off + 2 * i, i < sizeof paint / sizeof paint[0] ? paint[i] : 0);
    }
    cpu->sp += 10;
}

void USER_ENDPAINT(CPU *cpu) {
    const uint16_t seg = argument(cpu, 2), off = argument(cpu, 0);
    const uint16_t context = seg ? mem_read16(cpu, seg, off) : 0;
    cpu->ax = valid_context(context);
    if (cpu->ax) display_contexts[context - CONTEXT_BASE] = 0;
    cpu->sp += 10;
}

static void convert_window_point(CPU *cpu, int direction) {
    const uint16_t handle = argument(cpu, 4), seg = argument(cpu, 2), off = argument(cpu, 0);
    if (recomp_game.real_windows && handle && handle <= window_count && seg) {
        const Window *window = &windows[handle - 1];
        mem_write16(cpu, seg, off, (uint16_t)(mem_read16(cpu, seg, off) + direction * window->x));
        mem_write16(cpu, seg, off + 2, (uint16_t)(mem_read16(cpu, seg, off + 2) + direction * window->y));
    }
    cpu->ax = seg != 0;
    cpu->sp += 10;
}

void USER_CLIENTTOSCREEN(CPU *cpu) { convert_window_point(cpu, 1); }
void USER_SCREENTOCLIENT(CPU *cpu) { convert_window_point(cpu, -1); }

void USER_GETCLIENTRECT(CPU *cpu) {
    const uint16_t handle = argument(cpu, 4), seg = argument(cpu, 2), off = argument(cpu, 0);
    cpu->ax = 0;
    if ((!recomp_game.real_windows || (handle && handle <= window_count)) && seg) {
        const Window *window = recomp_game.real_windows ? &windows[handle - 1] : NULL;
        mem_write16(cpu, seg, off, 0);
        mem_write16(cpu, seg, off + 2, 0);
        mem_write16(cpu, seg, off + 4, window ? (uint16_t)window->width : DISPLAY_WIDTH);
        mem_write16(cpu, seg, off + 6, window ? (uint16_t)window->height : DISPLAY_HEIGHT);
        cpu->ax = 1;
    }
    cpu->sp += 10;
}

static void adjust_rectangle(CPU *cpu, int inflate) {
    const uint16_t seg = argument(cpu, 6), off = argument(cpu, 4);
    const int16_t dx = (int16_t)argument(cpu, 2), dy = (int16_t)argument(cpu, 0);
    if (seg) {
        for (int i = 0; i < 4; i++) {
            const int delta = (i & 1 ? dy : dx) * (inflate && i < 2 ? -1 : 1);
            const uint16_t position = off + i * 2;
            mem_write16(cpu, seg, position, (uint16_t)(mem_read16(cpu, seg, position) + delta));
        }
    }
    cpu->ax = seg != 0;
    cpu->sp += 12;
}

void USER_OFFSETRECT(CPU *cpu) { adjust_rectangle(cpu, 0); }
void USER_INFLATERECT(CPU *cpu) { adjust_rectangle(cpu, 1); }

enum { SYSTEM_MENU_BASE = 0x1C00 };

void USER_GETSYSTEMMENU(CPU *cpu) {
    const uint16_t handle = argument(cpu, 2);
    const uint16_t revert = argument(cpu, 0);
    cpu->ax = 0;
    if (handle && handle <= window_count) {
        if (revert) windows[handle - 1].menu_count = 0;
        else cpu->ax = SYSTEM_MENU_BASE + handle;
    }
    cpu->sp += 8;
}

void USER_APPENDMENU(CPU *cpu) {
    const int index = (int)argument(cpu, 8) - SYSTEM_MENU_BASE - 1;
    cpu->ax = 0;
    if (index >= 0 && index < window_count) {
        Window *window = &windows[index];
        if (window->menu_count < 16) {
            MenuItem *item = &window->menu_items[window->menu_count++];
            item->flags = argument(cpu, 6);
            item->id = argument(cpu, 4);
            if (argument(cpu, 2)) guest_string(cpu, argument(cpu, 2), argument(cpu, 0), item->label, sizeof item->label);
            cpu->ax = 1;
        }
    }
    cpu->sp += 14;
}

void USER_CHECKMENUITEM(CPU *cpu) {
    const int index = (int)argument(cpu, 4) - SYSTEM_MENU_BASE - 1;
    const uint16_t id = argument(cpu, 2), flags = argument(cpu, 0);
    cpu->ax = 0xFFFF;
    if (index >= 0 && index < window_count) {
        Window *window = &windows[index];
        for (uint16_t i = 0; i < window->menu_count; i++) {
            MenuItem *item = &window->menu_items[i];
            if ((flags & 0x0400 ? i : item->id) != id) continue;
            cpu->ax = item->flags & 0x0008;
            item->flags = (item->flags & ~0x0008u) | (flags & 0x0008);
            break;
        }
    }
    cpu->sp += 10;
}

void USER_SETWINDOWPOS(CPU *cpu) {
    const uint16_t handle = argument(cpu, 12), flags = argument(cpu, 0);
    cpu->ax = handle && handle <= window_count;
    if (cpu->ax) {
        Window *window = &windows[handle - 1];
        const int canvas_window = handle == application_window || handle == playpen_surface;
        if (!canvas_window && !(flags & 0x0002)) {
            window->x = (int16_t)argument(cpu, 8);
            window->y = (int16_t)argument(cpu, 6);
        }
        if (!canvas_window && !(flags & 0x0001)) {
            window->width = (int16_t)argument(cpu, 4);
            window->height = (int16_t)argument(cpu, 2);
        }
        if (flags & 0x0040) window->visible = 1;
        if (flags & 0x0080) window->visible = 0;
    }
    cpu->sp += 18;
}

void USER_MOVEWINDOW(CPU *cpu) {
    const uint16_t handle = argument(cpu, 10);
    cpu->ax = handle && handle <= window_count;
    if (cpu->ax && handle != application_window && handle != playpen_surface) {
        Window *window = &windows[handle - 1];
        window->x = (int16_t)argument(cpu, 8);
        window->y = (int16_t)argument(cpu, 6);
        window->width = (int16_t)argument(cpu, 4);
        window->height = (int16_t)argument(cpu, 2);
        if (argument(cpu, 0)) window->dirty = 1;
    }
    cpu->sp += 16;
}

void KERNEL_MAKEPROCINSTANCE(CPU *cpu) {
    cpu->ax = argument(cpu, 2);
    cpu->dx = argument(cpu, 4);
    cpu->sp += 10;
}

void KERNEL_FREEPROCINSTANCE(CPU *cpu) { cpu->sp += 8; }

void USER_ENUMWINDOWS(CPU *cpu) {
    const uint16_t callback_offset = argument(cpu, 4), callback_segment = argument(cpu, 6);
    const uint32_t parameter = long_argument(cpu, 0);
    cpu->ax = 1;
    for (uint16_t i = 0; i < window_count; i++) {
        if (windows[i].parent) continue;
        push16(cpu, i + 1);
        push16(cpu, (uint16_t)(parameter >> 16));
        push16(cpu, (uint16_t)parameter);
        push16(cpu, cpu->cs);
        push16(cpu, 0);
        dispatch_far(cpu, callback_segment, callback_offset);
        if (!cpu->ax) break;
    }
    cpu->sp += 12;
}

void KERNEL_GETMODULEFILENAME(CPU *cpu) {
    const RecompModule *module = recomp_module_of_hinst(argument(cpu, 6));
    if (!module) module = &RECOMP_MODULES[RECOMP_NUM_MODULES - 1];
    char path[160];
    snprintf(path, sizeof path, "%s\\%s", recomp_game.guest_dir, module->file);
    cpu->ax = copy_guest_string(cpu, path, argument(cpu, 4), argument(cpu, 2), argument(cpu, 0));
    cpu->sp += 12;
}

void USER_LOADSTRING(CPU *cpu) {
    char value[256] = "";
    ne_load_string(argument(cpu, 8), argument(cpu, 6), value, sizeof value);
    cpu->ax = copy_guest_string(cpu, value, argument(cpu, 4), argument(cpu, 2), argument(cpu, 0));
    cpu->sp += 14;
}

void KERNEL_FINDRESOURCE(CPU *cpu) {
    const uint16_t type_segment = argument(cpu, 2), type_offset = argument(cpu, 0);
    const uint16_t name_segment = argument(cpu, 6), name_offset = argument(cpu, 4);
    char type[64] = "", name[64] = "";
    if (type_segment) guest_string(cpu, type_segment, type_offset, type, sizeof type);
    if (name_segment) guest_string(cpu, name_segment, name_offset, name, sizeof name);
    cpu->ax = ne_find_resource(argument(cpu, 8), type_segment ? -1 : type_offset, type,
                               name_segment ? -1 : name_offset, name);
    cpu->sp += 14;
}

void KERNEL_GETVERSION(CPU *cpu) {
    cpu->ax = 0x0A03;
    cpu->dx = 0x0005;
    cpu->sp += 4;
}

void KERNEL_GETCURRENTTASK(CPU *cpu) {
    cpu->ax = 0x00FF;
    cpu->sp += 4;
}

void KERNEL_GETWINDOWSDIRECTORY(CPU *cpu) {
    cpu->ax = copy_guest_string(cpu, "C:\\WINDOWS", argument(cpu, 4), argument(cpu, 2), argument(cpu, 0));
    cpu->sp += 10;
}

void KERNEL_GETSYSTEMDIRECTORY(CPU *cpu) {
    cpu->ax = copy_guest_string(cpu, "C:\\CATZ\\WINSYS", argument(cpu, 4), argument(cpu, 2), argument(cpu, 0));
    cpu->sp += 10;
}

static int startup_pending;
static uint16_t queue_owner;
typedef struct { uint16_t hwnd, message, w_param; uint32_t l_param, time; int16_t x, y; } Message;
static Message *message_queue;
static uint16_t message_capacity, message_count;
static uint16_t controls_owner, controls_auto_owner;

typedef struct { uint16_t handle, id, segment, offset; uint32_t due, period; } Timer;
static Timer timers[32];
static int16_t pointer_x, pointer_y;
static uint16_t swapped_buttons, capture_window;

static uint32_t clock_milliseconds(void) {
    struct timespec time;
    if (clock_gettime(CLOCK_MONOTONIC, &time)) abort();
    return (uint32_t)((uint64_t)time.tv_sec * 1000 + time.tv_nsec / 1000000);
}

void TOOLHELP_TIMERCOUNT(CPU *cpu) {
    const uint16_t seg = argument(cpu, 2), off = argument(cpu, 0);
    cpu->ax = seg != 0;
    if (seg) {
        const uint32_t time = clock_milliseconds();
        mem_write32(cpu, seg, off + 4, time);
        mem_write32(cpu, seg, off + 8, time);
    }
    cpu->sp += 8;
}

static int enqueue_message(uint16_t hwnd, uint16_t message, uint16_t w_param, uint32_t l_param) {
    if (!message_capacity || message_count >= message_capacity) return 0;
    message_queue[message_count++] = (Message){hwnd,message,w_param,l_param,clock_milliseconds(),0,0};
    if (message >= 0x0200 && message <= 0x0205) {
        message_queue[message_count - 1].x = pointer_x;
        message_queue[message_count - 1].y = pointer_y;
    }
    return 1;
}

void inta_catz_dialog_command(uint16_t handle, uint16_t command) {
    if (handle && handle <= window_count) enqueue_message(handle, 0x0111, command, 0);
}

void inta_catz_dialog_focus(uint16_t handle, uint16_t id) {
    const DialogControl *item = control_for(handle, id);
    if (item) focused_control = control_handle(handle, item);
}

void inta_catz_dialog_check(uint16_t handle, uint16_t id, uint16_t checked) {
    DialogControl *item = control_for(handle, id);
    if (!item) return;
    item->checked = checked <= 2 ? checked : 0;
    enqueue_message(handle, 0x0111, id, control_handle(handle, item));
}

void inta_catz_dialog_scroll(uint16_t handle, uint16_t id, int16_t value) {
    DialogControl *item = control_for(handle, id);
    if (!item) return;
    set_scroll_position(item, value);
    const uint16_t message = (item->style & 1) ? 0x0115 : 0x0114;
    const uint32_t parameter = ((uint32_t)control_handle(handle, item) << 16) | (uint16_t)item->scroll_position;
    enqueue_message(handle, message, 4, parameter);
}

void inta_catz_dialog_change(uint16_t handle, uint16_t id) {
    DialogControl *item = control_for(handle, id);
    if (!item) return;
    enqueue_message(handle, 0x0111, id, ((uint32_t)0x0300 << 16) | control_handle(handle, item));
}

EM_JS(void, begin_modal, (uint16_t handle, const char *title, int16_t width, int16_t height), {
    if (typeof Module.beginModal === 'function') Module.beginModal(handle, UTF8ToString(title), width, height);
});

EM_JS(void, add_control, (uint16_t handle, const char *class_name, char *text, uint16_t capacity, uint16_t id, uint32_t style,
                           int16_t x, int16_t y, int16_t width, int16_t height), {
    if (typeof Module.addControl === 'function') Module.addControl(handle, UTF8ToString(class_name), UTF8ToString(text), id, style,
        x,y,width,height,value => {
            const bytes = HEAPU8.subarray(text,text+capacity);
            bytes.fill(0);
            new TextEncoder().encodeInto(value,bytes.subarray(0,-1));
        });
});

EM_JS(void, end_modal, (uint16_t handle), {
    if (typeof Module.endModal === 'function') Module.endModal(handle);
});

void inta_catz_post_input(uint16_t message, uint16_t w_param, uint32_t l_param) {
    if (message == 0x001C) {
        if (application_window) enqueue_message(application_window, message, w_param != 0, 0);
        return;
    }
    if (message >= 0x200 && message <= 0x205) {
        pointer_x = (int16_t)l_param;
        pointer_y = (int16_t)(l_param >> 16);
        if (swapped_buttons) {
            if (message >= 0x201 && message <= 0x202) message += 3;
            else if (message >= 0x204 && message <= 0x205) message -= 3;
            const uint16_t left = w_param & 1, right = w_param & 2;
            w_param = (w_param & ~3u) | (left << 1) | (right >> 1);
        }
        inta_catz_set_key(1, w_param & 1);
        inta_catz_set_key(2, w_param & 2);
        inta_catz_set_key(4, w_param & 16);
    }
    if (window_count && windows[0].window_class && ((message >= 0x100 && message <= 0x102) || (message >= 0x200 && message <= 0x205))) {
        const uint16_t active = trace_cpu ? mem_read16(trace_cpu, SEG_66, 0x1786) : 0;
        uint16_t target = active && active <= window_count ? active : 1;
        if (message >= 0x200 && capture_window) target = capture_window;
        enqueue_message(target, message, w_param, l_param);
    }
}

void USER_SETCAPTURE(CPU *cpu) {
    const uint16_t next = argument(cpu, 0);
    cpu->ax = capture_window;
    if (next && next <= window_count && windows[next - 1].window_class) capture_window = next;
    cpu->sp += 6;
}

void USER_RELEASECAPTURE(CPU *cpu) {
    cpu->ax = capture_window != 0;
    capture_window = 0;
    cpu->sp += 4;
}

void USER_GETCURSORPOS(CPU *cpu) {
    const uint16_t seg = argument(cpu, 2), off = argument(cpu, 0);
    if (seg) {
        mem_write16(cpu, seg, off, (uint16_t)pointer_x);
        mem_write16(cpu, seg, off + 2, (uint16_t)pointer_y);
    }
    cpu->sp += 8;
}

void USER_SWAPMOUSEBUTTON(CPU *cpu) {
    cpu->ax = swapped_buttons;
    swapped_buttons = argument(cpu, 0) != 0;
    cpu->sp += 6;
}

void USER_POSTMESSAGE(CPU *cpu) {
    cpu->ax = enqueue_message(argument(cpu, 8), argument(cpu, 6), argument(cpu, 4), long_argument(cpu, 0));
    cpu->sp += 14;
}

void USER_POSTQUITMESSAGE(CPU *cpu) {
    enqueue_message(0, 0x12, argument(cpu, 0), 0);
    cpu->sp += 6;
}

void USER_SETTIMER(CPU *cpu) {
    const uint16_t handle = argument(cpu, 8), id = argument(cpu, 6), ms = argument(cpu, 4);
    cpu->ax = 0;
    if (handle && handle <= window_count && id) {
        Timer *available = NULL;
        for (uint16_t i = 0; i < 32; i++) {
            Timer *timer = &timers[i];
            if (timer->handle == handle && timer->id == id) { available = timer; break; }
            if (!available && !timer->handle) available = timer;
        }
        if (available) {
            const uint32_t period = ms ? ((ms + 54u) / 55) * 55 : 55;
            *available = (Timer){handle,id,argument(cpu, 2),argument(cpu, 0),clock_milliseconds() + period,period};
            cpu->ax = id;
        }
    }
    cpu->sp += 14;
}

void USER_KILLTIMER(CPU *cpu) {
    const uint16_t handle = argument(cpu, 2), id = argument(cpu, 0);
    cpu->ax = 0;
    for (uint16_t i = 0; i < 32; i++) {
        Timer *timer = &timers[i];
        if (timer->handle != handle || timer->id != id) continue;
        *timer = (Timer){0};
        cpu->ax = 1;
        break;
    }
    cpu->sp += 8;
}

static int message_matches(Message message, uint16_t handle, uint16_t low, uint16_t high) {
    return message.message == 0x12 || ((!handle || message.hwnd == handle) &&
        ((!low && !high) || (message.message >= low && message.message <= high)));
}

static int take_message(uint16_t handle, uint16_t low, uint16_t high, int remove, Message *out) {
    for (uint16_t i = 0; i < message_count; i++) {
        if (!message_matches(message_queue[i], handle, low, high)) continue;
        *out = message_queue[i];
        if (remove) {
            const uint16_t remaining = --message_count - i;
            memmove(message_queue + i, message_queue + i + 1, (size_t)remaining * sizeof *message_queue);
        }
        return 1;
    }
    const uint32_t now = clock_milliseconds();
    for (uint16_t i = 0; i < window_count; i++) {
        if (!windows[i].visible || !windows[i].dirty) continue;
        Message message = {i+1,0x000F,0,0,now,0,0};
        if (!message_matches(message, handle, low, high)) continue;
        *out = message;
        if (remove) windows[i].dirty = 0;
        return 1;
    }
    for (uint16_t i = 0; i < 32; i++) {
        Timer *timer = &timers[i];
        if (!timer->handle || (int32_t)(now - timer->due) < 0) continue;
        Message message = {timer->handle,0x0113,timer->id,((uint32_t)timer->segment << 16) | timer->offset,now,0,0};
        if (!message_matches(message, handle, low, high)) continue;
        *out = message;
        if (remove) timer->due = now + timer->period;
        return 1;
    }
    return 0;
}

static uint16_t modal_dialog(CPU *cpu, uint16_t base, uint32_t parameter) {
    const uint16_t handle = create_dialog(cpu, base, parameter);
    if (!handle) return 0xFFFF;
    Window *dialog = &windows[handle - 1];
    if (!dialog->modal_finished) {
        dialog->visible = 1;
        dialog->dirty = 0;
        begin_modal(handle, dialog->title, dialog->width, dialog->height);
        for (uint16_t i = 0; i < dialog->control_count; i++) {
            DialogControl *control = &dialog->controls[i];
            add_control(handle, control->class_name, control->text, control->limit + 1, control->id, control->style,
                        control->x, control->y, control->width, control->height);
            update_control(handle, control);
        }
        while (!dialog->modal_finished) {
            Message message;
            if (!take_message(handle, 0, 0, 1, &message)) { yield_for_message(); continue; }
            if (message.message == 0x12) { enqueue_message(0, 0x12, message.w_param, 0); break; }
            call_window(cpu, handle, message.message, message.w_param, message.l_param);
        }
        call_window(cpu, handle, 0x0002, 0, 0);
        end_modal(handle);
    }
    const uint16_t result = dialog->modal_result;
    free(dialog->controls);
    memset(dialog, 0, sizeof *dialog);
    while (window_count && !windows[window_count - 1].window_class) window_count--;
    return result;
}

void USER_DIALOGBOXPARAM(CPU *cpu) {
    cpu->ax = modal_dialog(cpu, 4, long_argument(cpu, 0));
    cpu->sp += 20;
}

void USER_DIALOGBOX(CPU *cpu) {
    cpu->ax = modal_dialog(cpu, 0, 0);
    cpu->sp += 16;
}

void USER_ENDDIALOG(CPU *cpu) {
    const uint16_t handle = argument(cpu, 2);
    cpu->ax = handle && handle <= window_count;
    if (cpu->ax) {
        Window *dialog = &windows[handle - 1];
        dialog->modal_result = argument(cpu, 0);
        dialog->modal_finished = 1;
    }
    cpu->sp += 8;
}

static void write_message(CPU *cpu, uint16_t segment, uint16_t offset, Message message) {
    mem_write16(cpu, segment, offset, message.hwnd);
    mem_write16(cpu, segment, offset + 2, message.message);
    mem_write16(cpu, segment, offset + 4, message.w_param);
    mem_write32(cpu, segment, offset + 6, message.l_param);
    mem_write32(cpu, segment, offset + 10, message.time);
    mem_write16(cpu, segment, offset + 14, (uint16_t)message.x);
    mem_write16(cpu, segment, offset + 16, (uint16_t)message.y);
}

void USER_GETMESSAGE(CPU *cpu) {
    const uint16_t handle = argument(cpu, 4), low = argument(cpu, 2), high = argument(cpu, 0);
    const uint16_t segment = argument(cpu, 8), offset = argument(cpu, 6);
    Message message;
    while (!take_message(handle, low, high, 1, &message)) yield_for_message();
    write_message(cpu, segment, offset, message);
    cpu->ax = message.message != 0x12;
    cpu->sp += 14;
}

void USER_PEEKMESSAGE(CPU *cpu) {
    Message message;
    cpu->ax = take_message(argument(cpu, 6), argument(cpu, 4), argument(cpu, 2), argument(cpu, 0) & 1, &message);
    if (cpu->ax) write_message(cpu, argument(cpu, 10), argument(cpu, 8), message);
    cpu->sp += 16;
}

void USER_TRANSLATEMESSAGE(CPU *cpu) {
    /* Character input is posted directly by the browser's text input events. */
    cpu->ax = 0;
    cpu->sp += 8;
}

static int shelf_update_queued, shelf_move_requested;
static int shelf_visibility_requested = -1;
static int shelf_layer_requested = -1;
static int16_t shelf_left_requested, shelf_top_requested;

static void invalidate_shelf(CPU *cpu, uint32_t scene, uint32_t shelf) {
    const uint16_t saved_sp = cpu->sp;
    push16(cpu, shelf >> 16);
    push16(cpu, (uint16_t)shelf + SHELF_RECT_OFFSET);
    push16(cpu, scene >> 16);
    push16(cpu, (uint16_t)scene);
    push16(cpu, cpu->cs);
    push16(cpu, 0);
    dispatch_far(cpu, SEG_2, 0x15E9);
    cpu->sp = saved_sp;
}

static void apply_shelf_update(CPU *cpu) {
    const int move = shelf_move_requested, visible = shelf_visibility_requested;
    const int layer = shelf_layer_requested;
    shelf_update_queued = shelf_move_requested = 0;
    shelf_visibility_requested = shelf_layer_requested = -1;
    const uint32_t shelf = shelf_object(cpu);
    if (!shelf) return;
    const uint32_t scene = mem_read32(cpu, SEG_51, 0);
    const ShelfRect rect = shelf_rect(cpu, shelf);
    CPU saved = *cpu;
    const uint16_t chains[] = {mem_read16(cpu, cpu->ss, 0x10), mem_read16(cpu, cpu->ss, 0x14), mem_read16(cpu, cpu->ss, 0x16)};
    invalidate_shelf(cpu, scene, shelf);
    if (layer >= 0) {
        split_shelf = layer;
        if (split_shelf) shelf_bitmap_selector = 0;
    }
    if (move) {
        const int width = rect.right - rect.left;
        const int height = rect.bottom - rect.top;
        const int max_left = width <= DISPLAY_WIDTH ? DISPLAY_WIDTH - width : 0;
        const int max_top = height <= DISPLAY_HEIGHT ? DISPLAY_HEIGHT - height : 0;
        const int left = shelf_left_requested < 0 ? 0 : shelf_left_requested > max_left ? max_left : shelf_left_requested;
        const int top = shelf_top_requested < 0 ? 0 : shelf_top_requested > max_top ? max_top : shelf_top_requested;
        cpu->sp -= 8;
        const uint16_t rectangle = cpu->sp;
        mem_write16(cpu, cpu->ss, rectangle, left);
        mem_write16(cpu, cpu->ss, rectangle + 2, top);
        mem_write16(cpu, cpu->ss, rectangle + 4, left + width);
        mem_write16(cpu, cpu->ss, rectangle + 6, top + height);
        push16(cpu, cpu->ss);
        push16(cpu, rectangle);
        push16(cpu, 0);
        push16(cpu, shelf >> 16);
        push16(cpu, (uint16_t)shelf);
        push16(cpu, cpu->cs);
        push16(cpu, 0);
        dispatch_far(cpu, SEG_2, 0x216A);
        cpu->sp = saved.sp;
    }
    if (visible >= 0) {
        push16(cpu, shelf >> 16);
        push16(cpu, (uint16_t)shelf);
        push16(cpu, cpu->cs);
        push16(cpu, 0);
        dispatch_far(cpu, SEG_7, visible ? 0x0060 : 0x0090);
        cpu->sp = saved.sp;
    }
    invalidate_shelf(cpu, scene, shelf);
    saved.heap_next = cpu->heap_next;
    saved.next_sel = cpu->next_sel;
    *cpu = saved;
    mem_write16(cpu, cpu->ss, 0x10, chains[0]);
    mem_write16(cpu, cpu->ss, 0x14, chains[1]);
    mem_write16(cpu, cpu->ss, 0x16, chains[2]);
    update_shelf_rect(cpu);
}

void USER_DISPATCHMESSAGE(CPU *cpu) {
    const uint16_t segment = argument(cpu, 2), offset = argument(cpu, 0);
    const uint16_t handle = mem_read16(cpu, segment, offset), message = mem_read16(cpu, segment, offset + 2);
    const uint16_t w_param = mem_read16(cpu, segment, offset + 4);
    const uint32_t l_param = mem_read32(cpu, segment, offset + 6);
    cpu->ax = cpu->dx = 0;
    if (handle && handle <= window_count) {
        if (message == SHELF_UPDATE_MESSAGE) apply_shelf_update(cpu);
        else if (message == 0x0113 && l_param) {
            fprintf(stderr, "Timer callback requires a registered function dispatcher\n");
            abort();
        } else cpu->ax = call_window(cpu, handle, message, w_param, l_param);
    }
    cpu->sp += 8;
}

void KERNEL_INITTASK(CPU *cpu) {
    const RecompModule *game = &RECOMP_MODULES[RECOMP_NUM_MODULES - 1];
    mem_write8(cpu, game->dgroup, 0x80, 0);
    mem_write8(cpu, game->dgroup, 0x81, '\r');
    cpu->ax = 1;
    cpu->cx = game->stack;
    cpu->dx = 1;
    cpu->si = cpu->bp = 0;
    cpu->es = cpu->di = game->dgroup;
    cpu->bx = 0x80;
    startup_pending = 1;
    cpu->sp += 4;
}

void KERNEL_WAITEVENT(CPU *cpu) {
    if (!startup_pending || argument(cpu, 0)) {
        fprintf(stderr, "WaitEvent needs the browser message queue\n");
        abort();
    }
    startup_pending = 0;
    cpu->ax = 1;
    cpu->sp += 6;
}

void USER_INITAPP(CPU *cpu) {
    const uint16_t module = argument(cpu, 0);
    if (module == RECOMP_AUTO_DATA_SEG) queue_owner = module;
    cpu->ax = queue_owner == module && module;
    cpu->sp += 6;
}

void USER_SETMESSAGEQUEUE(CPU *cpu) {
    const uint16_t capacity = argument(cpu, 0);
    cpu->ax = 0;
    if (queue_owner && capacity) {
        Message *queue = calloc(capacity, sizeof *queue);
        if (queue) {
            free(message_queue);
            message_queue = queue;
            message_capacity = capacity;
            message_count = 0;
            cpu->ax = 1;
        }
    }
    cpu->sp += 6;
}

void CTL3DV2_CTL3DREGISTER(CPU *cpu) {
    const uint16_t handle = argument(cpu, 0);
    if (recomp_module_of_hinst(handle)) controls_owner = handle;
    cpu->ax = handle && controls_owner == handle;
    cpu->sp += 6;
}

void CTL3DV2_CTL3DUNREGISTER(CPU *cpu) {
    const uint16_t handle = argument(cpu, 0);
    cpu->ax = handle && controls_owner == handle;
    if (cpu->ax) {
        controls_owner = 0;
        if (controls_auto_owner == handle) controls_auto_owner = 0;
    }
    cpu->sp += 6;
}

void CTL3DV2_CTL3DAUTOSUBCLASS(CPU *cpu) {
    const uint16_t handle = argument(cpu, 0);
    if (handle && controls_owner == handle) controls_auto_owner = handle;
    cpu->ax = handle && controls_auto_owner == handle;
    cpu->sp += 6;
}

static void inta_unsupported_dos_call(unsigned number) {
    fprintf(stderr, "Unsupported DOS call AX=%04X\n", number);
    abort();
}

EM_JS(void, terminate_guest, (uint16_t code), {
    const error = new Error('Original Catz exited with code ' + code + '.');
    error.catzExitCode = code;
    throw error;
});

static int map_game_path(char *guest, char *path, size_t capacity) {
    char *remainder = guest;
    if (isalpha((unsigned char)remainder[0]) && remainder[1] == ':') remainder += 2;
    size_t size = (size_t)snprintf(path, capacity, "/game");
    int first = 1;
    char *cursor = NULL;
    for (char *part = strtok_r(remainder, "\\/", &cursor); part; part = strtok_r(NULL, "\\/", &cursor)) {
        if (!strcmp(part, ".")) continue;
        if (first && (!strcasecmp(part, "CATZ") || !strcasecmp(part, "WINDOWS"))) {
            first = 0;
            continue;
        }
        first = 0;
        if (!strcmp(part, "..")) return 0;
        DIR *directory = opendir(path);
        if (!directory) return 0;
        struct dirent *entry;
        int found = 0;
        while ((entry = readdir(directory))) {
            if (strcasecmp(entry->d_name, part)) continue;
            const size_t length = strlen(entry->d_name);
            if (size + length + 2 <= capacity) {
                path[size++] = '/';
                memcpy(path + size, entry->d_name, length + 1);
                size += length;
                found = 1;
            }
            break;
        }
        closedir(directory);
        if (!found) return 0;
    }
    return !first || remainder != guest || *guest == '\\' || *guest == '/' || !strcmp(guest, ".");
}

static int dos_path(CPU *cpu, char *path, size_t capacity) {
    char guest[256];
    guest_string(cpu, cpu->ds, cpu->dx, guest, sizeof guest);
    return map_game_path(guest, path, capacity);
}

typedef struct {
    DIR *directory;
    char path[320], pattern[192];
    uint8_t attributes;
} DosSearch;

static uint16_t dta_segment = RECOMP_AUTO_DATA_SEG, dta_offset = 0x80;
static DosSearch searches[16];
static uint8_t next_search;

static void uppercase_ascii(char *text) {
    for (; *text; text++) *text = (char)toupper((unsigned char)*text);
}

static int next_dos_file(CPU *cpu, uint8_t slot) {
    DosSearch *search = &searches[slot];
    struct dirent *entry;
    while (search->directory && (entry = readdir(search->directory))) {
        if (entry->d_name[0] == '.' || strlen(entry->d_name) > 12) continue;
        char name[13], filename[334];
        snprintf(name, sizeof name, "%s", entry->d_name);
        uppercase_ascii(name);
        if (fnmatch(search->pattern, name, 0)) continue;
        snprintf(filename, sizeof filename, "%s/%s", search->path, entry->d_name);
        struct stat info;
        if (stat(filename, &info) || (S_ISDIR(info.st_mode) && !(search->attributes & 0x10))) continue;
        struct tm date;
        uint16_t dos_date = 0, dos_time = 0;
        if (localtime_r(&info.st_mtime, &date) && date.tm_year >= 80 && date.tm_year < 208) {
            dos_date = (uint16_t)(((date.tm_year - 80) << 9) | ((date.tm_mon + 1) << 5) | date.tm_mday);
            dos_time = (uint16_t)((date.tm_hour << 11) | (date.tm_min << 5) | (date.tm_sec / 2));
        }
        mem_write8(cpu, dta_segment, dta_offset, 'I');
        mem_write8(cpu, dta_segment, dta_offset + 1, slot);
        mem_write8(cpu, dta_segment, dta_offset + 21, S_ISDIR(info.st_mode) ? 0x10 : 0x20);
        mem_write16(cpu, dta_segment, dta_offset + 22, dos_time);
        mem_write16(cpu, dta_segment, dta_offset + 24, dos_date);
        mem_write32(cpu, dta_segment, dta_offset + 26, S_ISDIR(info.st_mode) ? 0 : (uint32_t)info.st_size);
        copy_guest_string(cpu, name, dta_segment, dta_offset + 30, sizeof name);
        return 1;
    }
    if (search->directory) closedir(search->directory);
    search->directory = NULL;
    mem_write8(cpu, dta_segment, dta_offset, 0);
    return 0;
}

static int find_dos_file(CPU *cpu) {
    char name[192], parent[192];
    guest_string(cpu, cpu->ds, cpu->dx, name, sizeof name);
    const char *leaf = profile_leaf(name);
    const uint8_t slot = next_search++ % (sizeof searches / sizeof searches[0]);
    DosSearch *search = &searches[slot];
    if (search->directory) closedir(search->directory);
    search->directory = NULL;
    mem_write8(cpu, dta_segment, dta_offset, 0);
    if (leaf != name) {
        snprintf(parent, sizeof parent, "%.*s", (int)(leaf - name), name);
        if (!map_game_path(parent, search->path, sizeof search->path)) return 0;
    } else snprintf(search->path, sizeof search->path, "/game");
    snprintf(search->pattern, sizeof search->pattern, "%s", !strcmp(leaf, "*.*") ? "*" : leaf);
    uppercase_ascii(search->pattern);
    search->attributes = cpu->cl;
    search->directory = opendir(search->path);
    return next_dos_file(cpu, slot);
}

void MMSYSTEM_SNDPLAYSOUND(CPU *cpu) {
    const uint16_t flags = argument(cpu, 0), off = argument(cpu, 2), seg = argument(cpu, 4);
    cpu->ax = 0;
    if (!seg && !off) cpu->ax = present_sound(NULL, 0, flags);
    else if (flags & 4) {
        const uint32_t pointer = seg_off(cpu, seg, off);
        if (pointer <= cpu->mem_size && cpu->mem_size - pointer >= 12) {
            const uint8_t *bytes = cpu->mem + pointer;
            const uint32_t size = dword(bytes + 4);
            if (!memcmp(bytes, "RIFF", 4) && size >= 4 && size <= cpu->mem_size - pointer - 8)
                cpu->ax = present_sound(bytes, size + 8, flags);
        }
    } else {
        char guest[256], path[320];
        guest_string(cpu, seg, off, guest, sizeof guest);
        FILE *file = map_game_path(guest, path, sizeof path) ? fopen(path, "rb") : NULL;
        if (file) {
            fseek(file, 0, SEEK_END);
            const long size = ftell(file);
            if (size >= 12 && size <= 16 * 1024 * 1024 && !fseek(file, 0, SEEK_SET)) {
                uint8_t *bytes = malloc((size_t)size);
                if (bytes && fread(bytes, 1, (size_t)size, file) == (size_t)size && !memcmp(bytes, "RIFF", 4))
                    cpu->ax = present_sound(bytes, (uint32_t)size, flags);
                free(bytes);
            }
            fclose(file);
        }
    }
    cpu->sp += 10;
}

static FILE *dos_handles[64];

enum { PHOTO_FILENAME_CAPACITY = 69, PHOTO_MAX_BYTES = 128 * 1024 };
static const char photo_directory[] = "/game/catzpix";
static const char photo_guest_directory[] = "C:\\CATZ\\catzpix\\";
static char photo_filename[PHOTO_FILENAME_CAPACITY];
static uint16_t photo_handle;

EM_ASYNC_JS(int, choose_photo_file, (const char *suggestion, char *output, size_t capacity), {
    if (typeof Module.choosePhotoFile !== 'function') return 0;
    try {
        const filename = await Module.choosePhotoFile(UTF8ToString(suggestion));
        if (typeof filename !== 'string') return 0;
        const bytes = new TextEncoder().encode(filename);
        if (!bytes.length || bytes.length >= capacity || bytes.includes(0)) return 0;
        HEAPU8.set(bytes, output);
        HEAPU8[output + bytes.length] = 0;
        return 1;
    } catch {
        return 0;
    }
});

EM_JS(void, notify_photo_saved, (const char *name, const uint8_t *bytes, uint32_t length), {
    Module.onPhotoSaved?.(UTF8ToString(name), length ? HEAPU8.slice(bytes, bytes + length) : null);
});

static int valid_photo_filename(const char *name) {
    const size_t length = strlen(name);
    if (length < 5 || length >= PHOTO_FILENAME_CAPACITY || strcasecmp(name + length - 4, ".bmp") ||
        name[0] == ' ' || name[length - 5] == ' ') return 0;
    for (size_t i = 0; i < length - 4; i++) {
        const unsigned char c = (unsigned char)name[i];
        if (c > 127 || (!isalnum(c) && c != ' ' && c != '-' && c != '_')) return 0;
    }
    return 1;
}

void COMMDLG_GETSAVEFILENAME(CPU *cpu) {
    const uint16_t off = argument(cpu, 0), seg = argument(cpu, 2);
    cpu->sp += 8;
    cpu->ax = 0;
    if (!seg || mem_read32(cpu, seg, off) != 0x48 || photo_handle) return;
    const uint16_t file_off = mem_read16(cpu, seg, off + 0x18);
    const uint16_t file_seg = mem_read16(cpu, seg, off + 0x1A);
    const uint32_t capacity = mem_read32(cpu, seg, off + 0x1C);
    if (!file_seg || capacity <= sizeof photo_guest_directory || capacity > 256) return;
    char suggestion[256], selected[PHOTO_FILENAME_CAPACITY], path[128], resolved[128];
    guest_string(cpu, file_seg, file_off, suggestion, sizeof suggestion);
    if (!choose_photo_file(profile_leaf(suggestion), selected, sizeof selected) || !valid_photo_filename(selected)) return;
    snprintf(path, sizeof path, "%s%s", photo_guest_directory, selected);
    if (strlen(path) >= capacity || map_game_path(path, resolved, sizeof resolved)) return;
    snprintf(path, sizeof path, "%s%s", photo_guest_directory, selected);
    copy_guest_string(cpu, path, file_seg, file_off, (uint16_t)capacity);
    const uint16_t title_off = mem_read16(cpu, seg, off + 0x20);
    const uint16_t title_seg = mem_read16(cpu, seg, off + 0x22);
    const uint32_t title_capacity = mem_read32(cpu, seg, off + 0x24);
    if (title_seg && title_capacity && title_capacity <= 256)
        copy_guest_string(cpu, selected, title_seg, title_off, (uint16_t)title_capacity);
    mem_write16(cpu, seg, off + 0x34, sizeof photo_guest_directory - 1);
    mem_write16(cpu, seg, off + 0x36, (uint16_t)(strlen(path) - 3));
    snprintf(photo_filename, sizeof photo_filename, "%s", selected);
    cpu->ax = 1;
}

static void export_photo(void) {
    char path[sizeof photo_directory + PHOTO_FILENAME_CAPACITY];
    snprintf(path, sizeof path, "%s/%s", photo_directory, photo_filename);
    FILE *file = fopen(path, "rb");
    uint8_t *bytes = NULL;
    uint32_t length = 0;
    if (file) {
        const long size = !fseek(file, 0, SEEK_END) ? ftell(file) : -1;
        if (size >= 54 && size <= PHOTO_MAX_BYTES && !fseek(file, 0, SEEK_SET)) {
            bytes = malloc((size_t)size);
            if (bytes && fread(bytes, 1, (size_t)size, file) == (size_t)size &&
                bytes[0] == 'B' && bytes[1] == 'M' && dword(bytes + 2) == (uint32_t)size &&
                dword(bytes + 10) >= 54 && dword(bytes + 10) < (uint32_t)size)
                length = (uint32_t)size;
        }
        fclose(file);
    }
    if (!length) remove(path);
    notify_photo_saved(photo_filename, bytes, length);
    free(bytes);
    photo_filename[0] = '\0';
}

static FILE *file_handle(uint16_t handle) {
    const int index = (int)handle - 5;
    return index >= 0 && (unsigned)index < sizeof dos_handles / sizeof dos_handles[0] ? dos_handles[index] : NULL;
}

static uint16_t open_guest_file(const char *name, const char *mode) {
    char guest[256], path[320];
    snprintf(guest, sizeof guest, "%s", name);
    if (!map_game_path(guest, path, sizeof path)) {
        if (mode[0] != 'w') return UINT16_MAX;
        const char *leaf = profile_leaf(name);
        if (!*leaf || !strcmp(leaf, ".") || !strcmp(leaf, "..") || strpbrk(leaf, "<>:\"|?*")) return UINT16_MAX;
        size_t parent = (size_t)(leaf - name);
        if (parent) {
            memcpy(guest, name, parent);
            guest[parent] = '\0';
            if (!map_game_path(guest, path, sizeof path)) return UINT16_MAX;
        } else snprintf(path, sizeof path, "/game");
        const size_t length = strlen(path);
        if (length + strlen(leaf) + 2 > sizeof path) return UINT16_MAX;
        snprintf(path + length, sizeof path - length, "/%s", leaf);
    }
    for (uint16_t index = 0; index < sizeof dos_handles / sizeof dos_handles[0]; index++) {
        if (dos_handles[index]) continue;
        dos_handles[index] = fopen(path, mode);
        return dos_handles[index] ? index + 5 : UINT16_MAX;
    }
    return UINT16_MAX;
}

void KERNEL_OPENFILE(CPU *cpu) {
    const uint16_t style = argument(cpu, 0), seg = argument(cpu, 4), off = argument(cpu, 2);
    char name[192] = "";
    if (argument(cpu, 8)) guest_string(cpu, argument(cpu, 8), argument(cpu, 6), name, sizeof name);
    cpu->ax = open_guest_file(name, (style & 0x1000) ? "w+b" : (style & 3) ? "r+b" : "rb");
    if ((style & 0x1000) && photo_filename[0] &&
        !strncmp(name, photo_guest_directory, sizeof photo_guest_directory - 1) &&
        !strcmp(name + sizeof photo_guest_directory - 1, photo_filename)) {
        if (cpu->ax != UINT16_MAX) photo_handle = cpu->ax;
        else {
            notify_photo_saved(photo_filename, NULL, 0);
            photo_filename[0] = '\0';
        }
    }
    if ((style & 0x4000) && cpu->ax != UINT16_MAX) {
        fclose(dos_handles[cpu->ax - 5]);
        dos_handles[cpu->ax - 5] = NULL;
        cpu->ax = 1;
    }
    if (seg) {
        mem_write8(cpu, seg, off, 136);
        mem_write8(cpu, seg, off + 1, 1);
        mem_write16(cpu, seg, off + 2, cpu->ax == UINT16_MAX ? 2 : 0);
        mem_write32(cpu, seg, off + 4, 0);
        copy_guest_string(cpu, name, seg, off + 8, 128);
    }
    cpu->sp += 14;
}

void KERNEL__LOPEN(CPU *cpu) {
    char name[192] = "";
    if (argument(cpu, 4)) guest_string(cpu, argument(cpu, 4), argument(cpu, 2), name, sizeof name);
    cpu->ax = open_guest_file(name, argument(cpu, 0) & 3 ? "r+b" : "rb");
    cpu->sp += 10;
}

void KERNEL__LCLOSE(CPU *cpu) {
    const uint16_t handle = argument(cpu, 0);
    FILE *file = file_handle(handle);
    cpu->ax = UINT16_MAX;
    if (file) {
        cpu->ax = fclose(file) ? UINT16_MAX : 0;
        dos_handles[handle - 5] = NULL;
        if (handle == photo_handle) {
            photo_handle = 0;
            export_photo();
        }
    }
    cpu->sp += 6;
}

static void transfer_file(CPU *cpu, int write) {
    const uint16_t count = argument(cpu, 0), seg = argument(cpu, 4), off = argument(cpu, 2);
    FILE *file = file_handle(argument(cpu, 6));
    cpu->ax = UINT16_MAX;
    if (file && seg) {
        uint16_t done = 0;
        for (; done < count; done++) {
            if (write) {
                if (fputc(mem_read8(cpu, seg, (uint16_t)(off + done)), file) == EOF) break;
            } else {
                const int value = fgetc(file);
                if (value == EOF) break;
                mem_write8(cpu, seg, (uint16_t)(off + done), (uint8_t)value);
            }
        }
        cpu->ax = ferror(file) ? UINT16_MAX : done;
    }
    cpu->sp += 12;
}

void KERNEL__LREAD(CPU *cpu) { transfer_file(cpu, 0); }
void KERNEL__LWRITE(CPU *cpu) { transfer_file(cpu, 1); }

void KERNEL__LLSEEK(CPU *cpu) {
    const uint16_t origin = argument(cpu, 0);
    const int origins[] = {SEEK_SET,SEEK_CUR,SEEK_END};
    FILE *file = file_handle(argument(cpu, 6));
    long position = -1;
    if (file && origin < 3 && !fseek(file, (int32_t)long_argument(cpu, 2), origins[origin])) position = ftell(file);
    cpu->ax = (uint16_t)position;
    cpu->dx = (uint16_t)((uint32_t)position >> 16);
    cpu->sp += 12;
}

static void dos_file(CPU *cpu) {
    const int index = (int)cpu->bx - 5;
    cpu->flags |= FLAG_CF;
    switch (cpu->ah) {
    case 0x3C: case 0x3D: {
        char name[192];
        const int create = cpu->ah == 0x3C;
        const uint16_t access = cpu->al & 7;
        if (!create && access > 2) { cpu->ax = 5; return; }
        guest_string(cpu, cpu->ds, cpu->dx, name, sizeof name);
        const uint16_t handle = open_guest_file(name, create ? "w+b" : access ? "r+b" : "rb");
        if (handle == UINT16_MAX) { cpu->ax = create ? 5 : 2; return; }
        cpu->ax = handle;
        cpu->flags &= ~FLAG_CF;
        return;
    }
    case 0x3E:
    case 0x3F:
    case 0x40:
    case 0x42:
        break;
    default:
        inta_unsupported_dos_call(cpu->ax);
    }
    if (index < 0 || (unsigned)index >= sizeof dos_handles / sizeof dos_handles[0] || !dos_handles[index]) {
        cpu->ax = 6;
        return;
    }
    FILE *file = dos_handles[index];
    if (cpu->ah == 0x3E) {
        fclose(file);
        dos_handles[index] = NULL;
        cpu->ax = 0;
    } else if (cpu->ah == 0x3F || cpu->ah == 0x40) {
        const int write = cpu->ah == 0x40;
        uint16_t count = 0;
        for (; count < cpu->cx; count++) {
            const uint16_t offset = (uint16_t)(cpu->dx + count);
            if (write) {
                if (fputc(mem_read8(cpu, cpu->ds, offset), file) == EOF) break;
            } else {
                const int value = fgetc(file);
                if (value == EOF) break;
                mem_write8(cpu, cpu->ds, offset, (uint8_t)value);
            }
        }
        if (ferror(file)) { cpu->ax = 5; return; }
        cpu->ax = count;
    } else {
        const int modes[] = {SEEK_SET, SEEK_CUR, SEEK_END};
        const int32_t offset = (int32_t)(((uint32_t)cpu->cx << 16) | cpu->dx);
        if (cpu->al > 2 || fseek(file, offset, modes[cpu->al])) { cpu->ax = 25; return; }
        const long position = ftell(file);
        if (position < 0) { cpu->ax = 25; return; }
        cpu->ax = (uint16_t)position;
        cpu->dx = (uint16_t)((uint32_t)position >> 16);
    }
    cpu->flags &= ~FLAG_CF;
}

static void inta_untranslated_call(unsigned segment, unsigned offset) {
    fprintf(stderr, "Untranslated call %04X:%04X\n", segment, offset);
    unsigned begin = g_fn_ring_pos > 30 ? g_fn_ring_pos - 30 : 0;
    for (unsigned i = begin; i < g_fn_ring_pos; i++) fprintf(stderr, "%s%s", i == begin ? "" : " ", g_fn_ring[i & (RECOMP_FN_RING_SIZE - 1)]);
    fputc('\n', stderr);
    abort();
}
extern int recomp_dispatch_lookup(CPU *cpu, uint16_t segment, uint16_t offset);

void dispatch_near(CPU *cpu, uint16_t segment, uint16_t offset) {
    if (!recomp_dispatch_lookup(cpu, segment, offset)) {
        const uint16_t return_ip = mem_read16(cpu, cpu->ss, cpu->sp);
        fprintf(stderr, "Return frame %04X:%04X with DS=%04X\n", mem_read16(cpu, cpu->ss, cpu->sp + 2), return_ip, cpu->ds);
        if (!segment && !offset && return_ip == 0x356C) {
            const uint16_t root = mem_read16(cpu, SEG_51, 0), sel = mem_read16(cpu, SEG_51, 2);
            const uint16_t object = mem_read16(cpu, sel, (uint16_t)(root + 0x1F6));
            const uint16_t object_seg = mem_read16(cpu, sel, (uint16_t)(root + 0x1F8));
            const uint32_t vtable = mem_read32(cpu, object_seg, object);
            fprintf(stderr, "Adoption context: root=%04X:%04X sound=%04X:%04X vtable=%08X\n", sel, root, object_seg, object, vtable);
        }
        inta_untranslated_call(segment, offset);
    }
}

void dispatch_far(CPU *cpu, uint16_t segment, uint16_t offset) {
    dispatch_near(cpu, segment, offset);
}

void dos_int21(CPU *cpu) {
    const char *game_dir = recomp_game.guest_dir;
    const uint8_t game_drive = (uint8_t)(toupper((unsigned char)game_dir[0]) - 'A');
    if (cpu->ah == 0x19) {
        cpu->al = game_drive;
        return;
    }
    if (cpu->ah == 0x39 || cpu->ah == 0x3B || cpu->ah == 0x47) {
        cpu->flags |= FLAG_CF;
        if (cpu->ah == 0x39) {
            char name[16];
            guest_string(cpu, cpu->ds, cpu->dx, name, sizeof name);
            cpu->ax = 5;
            if (strcasecmp(name, "catzpix") || mkdir(photo_directory, 0700)) return;
        } else if (cpu->ah == 0x3B) {
            char path[320];
            cpu->ax = 3;
            if (!dos_path(cpu, path, sizeof path) || strcmp(path, "/game")) return;
        } else {
            cpu->ax = 15;
            if (cpu->dl && cpu->dl != game_drive + 1) return;
            copy_guest_string(cpu, game_dir + 3, cpu->ds, cpu->si, 64);
        }
        cpu->ax = 0;
        cpu->flags &= ~FLAG_CF;
        return;
    }
    if (cpu->ah == 0x1A) {
        dta_segment = cpu->ds;
        dta_offset = cpu->dx;
        return;
    }
    if (cpu->ah == 0x2F) {
        cpu->es = dta_segment;
        cpu->bx = dta_offset;
        return;
    }
    if (cpu->ah == 0x4E || cpu->ah == 0x4F) {
        const uint8_t slot = mem_read8(cpu, dta_segment, dta_offset + 1);
        const int found = cpu->ah == 0x4E ? find_dos_file(cpu) :
            mem_read8(cpu, dta_segment, dta_offset) == 'I' && slot < sizeof searches / sizeof searches[0] && next_dos_file(cpu, slot);
        cpu->ax = found ? 0 : 0x12;
        if (found) cpu->flags &= ~FLAG_CF;
        else cpu->flags |= FLAG_CF;
        return;
    }
    if (cpu->ah == 0x30) {
        cpu->ax = 5;
        cpu->flags &= ~FLAG_CF;
        return;
    }
    /* Open console handles are backed by the browser host's redirected streams. */
    if (cpu->ax == 0x4400) {
        cpu->dx = 0;
        cpu->ax = 0;
        cpu->flags &= ~FLAG_CF;
        return;
    }
    if (cpu->ah == 0x2A || cpu->ah == 0x2C) {
        struct timespec now;
        struct tm value;
        if (!timespec_get(&now, TIME_UTC) || !localtime_r(&now.tv_sec, &value)) abort();
        if (cpu->ah == 0x2A) {
            cpu->cx = (uint16_t)(value.tm_year + 1900);
            cpu->dh = (uint8_t)(value.tm_mon + 1);
            cpu->dl = (uint8_t)value.tm_mday;
            cpu->al = (uint8_t)value.tm_wday;
        } else {
            cpu->ch = (uint8_t)value.tm_hour;
            cpu->cl = (uint8_t)value.tm_min;
            cpu->dh = (uint8_t)value.tm_sec;
            cpu->dl = (uint8_t)(now.tv_nsec / 10000000);
        }
        cpu->flags &= ~FLAG_CF;
        return;
    }
    if (cpu->ax == 0x4300 || cpu->ax == 0x4301) {
        const int set_attributes = cpu->al == 1;
        char path[320];
        struct stat info;
        if (dos_path(cpu, path, sizeof path) && !stat(path, &info)) {
            if (set_attributes && chmod(path, (info.st_mode & 0777) & ~0222u | (cpu->cx & 1 ? 0 : 0200))) {
                cpu->ax = 5;
                cpu->flags |= FLAG_CF;
            } else {
                if (!set_attributes) cpu->cx = (S_ISDIR(info.st_mode) ? 0x10 : 0) | (!(info.st_mode & 0200) ? 1 : 0);
                cpu->flags &= ~FLAG_CF;
            }
        } else {
            cpu->ax = 2;
            cpu->flags |= FLAG_CF;
        }
        return;
    }
    if (cpu->ah == 0x4C) {
        terminate_guest(cpu->al);
        return;
    }
    if ((cpu->ah >= 0x3C && cpu->ah <= 0x40) || cpu->ah == 0x42) {
        dos_file(cpu);
        return;
    }
    inta_unsupported_dos_call(cpu->ax);
}

uint32_t inta_catz_image_size(void) { return RECOMP_IMAGE_SIZE; }

uintptr_t inta_catz_allocate_image(void) { return (uintptr_t)malloc(RECOMP_IMAGE_SIZE); }

static CPU engine_cpu;
static int loaded;

int inta_catz_configure_display(uint16_t width, uint16_t height, uint16_t top) {
    if (loaded || width < 280 || height < 340 || width > MAX_DISPLAY_WIDTH || height > MAX_DISPLAY_HEIGHT) return 0;
    display_width = width;
    display_height = height;
    panel_top = top;
    return 1;
}

static int request_game_command(uint16_t command) {
    if (!loaded) return 0;
    const uint16_t target = mem_read16(&engine_cpu, SEG_66, 0x1786);
    if (!target || target > window_count || mem_read16(&engine_cpu, SEG_66, 0x13F4)) return 0;
    if (!enqueue_message(target, 0x083B, 0, 0)) return 0;
    mem_write16(&engine_cpu, SEG_66, 0x13F4, command);
    return 1;
}

int inta_catz_set_scene(int desktop) { return request_game_command(desktop ? 11 : 10); }

static int queue_shelf_update(void) {
    if (!loaded || !application_window || !shelf_object(&engine_cpu)) return 0;
    if (!shelf_update_queued) shelf_update_queued = enqueue_message(application_window, SHELF_UPDATE_MESSAGE, 0, 0);
    return shelf_update_queued;
}

int inta_catz_set_shelf_position(int16_t left, int16_t top) {
    if (!queue_shelf_update()) return 0;
    shelf_left_requested = left;
    shelf_top_requested = top;
    shelf_move_requested = 1;
    return 1;
}

int inta_catz_show_shelf(int visible) {
    if (!queue_shelf_update()) return 0;
    shelf_visibility_requested = visible != 0;
    return 1;
}

int inta_catz_set_shelf_layer(int enabled) {
    if (!queue_shelf_update()) return 0;
    shelf_layer_requested = enabled != 0;
    return 1;
}

int inta_catz_can_adopt(void) { return loaded && mem_read16(&engine_cpu, SEG_66, 0x14B4); }

int inta_catz_adopt(void) { return inta_catz_can_adopt() && request_game_command(9); }

int inta_catz_stop_game(void) {
    return loaded && enqueue_message(0, 0x0012, 0, 0);
}

int inta_catz_load_dll(uint8_t *image, uint32_t size) {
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

    const RecompModule *engine = &RECOMP_MODULES[0];
    cpu->ds = cpu->es = cpu->di = engine->dgroup;
    cpu->ss = RECOMP_STACK_SEG;
    cpu->sp = RECOMP_STACK_SP ? RECOMP_STACK_SP : 0xFFFE;
    cpu->cs = engine->cs;
    cpu->cx = engine->heap;
    seg001_0000(cpu);
    loaded = cpu->ax == 1;
    if (!loaded) cpu_free(cpu);
    return cpu->ax;
}

int inta_catz_start_game(void) {
    if (!loaded) return -1;
    CPU *cpu = &engine_cpu;
    const RecompModule *game = &RECOMP_MODULES[RECOMP_NUM_MODULES - 1];
    cpu->ds = cpu->es = game->dgroup;
    cpu->ss = RECOMP_STACK_SEG;
    cpu->sp = RECOMP_STACK_SP ? RECOMP_STACK_SP : 0xFFFE;
    cpu->cs = game->cs;
    dispatch_far(cpu, game->cs, game->ip);
    return cpu->ax;
}
