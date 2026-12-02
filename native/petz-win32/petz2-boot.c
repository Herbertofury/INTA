/* Petz II native Win32 bindings for the local Emscripten startup test. */
#include <ctype.h>
#include <dirent.h>
#include <errno.h>
#include <limits.h>
#include <math.h>
#include <stdbool.h>
#include <time.h>
#include <strings.h>
#include "win32hle.h"
#include "host.h"
#include "petz2-content.h"

enum { image_base = 0x00400000, image_size = 0x001ea000, guest_size = 0x00800000, crt_base = 0x00700000 };
enum { exception_vtable = crt_base + 0x400, exception_message = crt_base + 0x460 };
void eh32_standalone_init(void);
void petz2_dispatch_cxx_throw(void);
void petz2_register_audio(void);
enum { screen_width = 640, screen_height = 480 };
static uint32_t exit_handlers[64];
static size_t exit_handler_count;
static uint32_t signal_handlers[32];
static uint32_t random_seed = 1;
static void missing_import(const char *name) {
    fprintf(stderr, "Missing native import: %s at Petz II function %08x\n", name, g_cur_func);
    abort();
}

static void make_cpp_exception(void) {
    MEM32(g_ecx) = exception_vtable;
    MEM32(g_ecx + 4) = 0;
    MEM32(g_ecx + 8) = 0;
    RET(g_ecx, 0);
}

static void copy_cpp_exception(void) {
    uint32_t other = A32(0);
    const char *message = hle_ptr(MEM32(other + 4));
    uint32_t owns_message = MEM32(other + 8);
    MEM32(g_ecx) = exception_vtable;
    MEM32(g_ecx + 4) = owns_message && message ? hle_va(strdup(message)) : hle_va(message);
    MEM32(g_ecx + 8) = owns_message;
    RET(g_ecx, 1);
}

static void release_cpp_exception(uint32_t object) {
    MEM32(object) = exception_vtable;
    if (MEM32(object + 8)) free(hle_ptr(MEM32(object + 4)));
}

static void destroy_cpp_exception(void) {
    release_cpp_exception(g_ecx);
    RETV(0);
}

static void delete_cpp_exception(void) {
    uint32_t object = g_ecx, flags = A32(0);
    if (flags & 2u) {
        uint32_t allocation = object - 4u;
        uint32_t count = MEM32(allocation);
        while (count) release_cpp_exception(object + 12u * --count);
        free(hle_ptr(allocation));
    } else {
        release_cpp_exception(object);
        if (flags & 1u) free(hle_ptr(object));
    }
    RET(object, 1);
}

static void cpp_exception_message(void) {
    uint32_t message = MEM32(g_ecx + 4);
    RET(message ? message : exception_message, 0);
}

static void initialize_cpp_exception_vtable(void) {
    const uint32_t locator = crt_base + 0x408, hierarchy = crt_base + 0x41c;
    const uint32_t bases = crt_base + 0x42c, base = crt_base + 0x430, type = crt_base + 0x480;
    MEM32(exception_vtable - 4) = locator;
    MEM32(exception_vtable) = hle_resolve("PetzIIExceptionDelete");
    MEM32(exception_vtable + 4) = hle_resolve("?what@exception@@UBEPBDXZ");
    MEM32(locator + 12) = type;
    MEM32(locator + 16) = hierarchy;
    MEM32(hierarchy + 8) = 1;
    MEM32(hierarchy + 12) = bases;
    MEM32(bases) = base;
    MEM32(base) = type;
    MEM32(base + 12) = UINT32_MAX; /* This base does not use a virtual-base table. */
    const char name[] = ".?AVexception@@";
    const char message[] = "Unknown exception";
    memcpy(hle_ptr(type + 8), name, sizeof(name));
    memcpy(hle_ptr(exception_message), message, sizeof(message));
}

static void set_app_type(void) {
    MEM32(crt_base + 4) = MEM32(g_esp + 4);
    g_esp += 4;
}

static void fmode_address(void) {
    g_eax = crt_base + 8;
    g_esp += 4;
}

static void commode_address(void) {
    g_eax = crt_base + 12;
    g_esp += 4;
}

static void command_line_address(void) {
    g_eax = crt_base + 16;
    g_esp += 4;
}

static void get_main_args(void) {
    MEM32(MEM32(g_esp + 4)) = 1;
    MEM32(MEM32(g_esp + 8)) = crt_base + 20;
    MEM32(MEM32(g_esp + 12)) = crt_base + 28;
    g_eax = 0;
    g_esp += 4;
}

static void control_fp(void) {
    // MSVCRT's process FP control word, in its public _controlfp bit layout.
    const uint32_t supported = 0x030b031fu;
    uint32_t value = MEM32(g_esp + 4);
    uint32_t mask = MEM32(g_esp + 8) & supported;
    g_eax = (MEM32(crt_base + 64) & ~mask) | (value & mask);
    MEM32(crt_base + 64) = g_eax;
    g_esp += 4;
}

static void init_term(void) {
    uint32_t first = MEM32(g_esp + 4);
    uint32_t last = MEM32(g_esp + 8);
    bool in_game = first >= image_base && last <= image_base + image_size;
    if (first > last || (!in_game && !petz2_content_range(first, last))) abort();
    for (uint32_t slot = first; slot < last; slot += 4) {
        uint32_t address = MEM32(slot);
        if (!address) continue;
        recomp_func_t initialize = recomp_lookup(address);
        if (!initialize) missing_import("CRT initializer outside AOT dispatch");
        g_esp -= 4;
        MEM32(g_esp) = RECOMP_RETADDR;
        initialize();
    }
    g_esp += 4;
}

static void get_system_metrics(void) {
    switch (MEM32(g_esp + 4)) {
        case 0: case 16: case 78: g_eax = screen_width; break;
        case 1: case 17: case 79: g_eax = screen_height; break;
        case 2: case 3: g_eax = 16; break;
        case 4: case 15: g_eax = 19; break;
        case 71: case 72: g_eax = 13; break;
        case 5: case 6: case 19: case 75: case 80: g_eax = 1; break;
        case 7: case 8: case 43: g_eax = 3; break;
        case 11: case 12: case 13: case 14: g_eax = 32; break;
        case 32: case 33: case 36: case 37: g_eax = 4; break;
        case 23: g_eax = 0; break;
        default: missing_import("GetSystemMetrics requested an unsupported metric");
    }
    g_esp += 8;
}

static void on_exit(void) {
    uint32_t handler = MEM32(g_esp + 4);
    if (handler && exit_handler_count < sizeof(exit_handlers) / sizeof(*exit_handlers)) {
        exit_handlers[exit_handler_count++] = handler;
        g_eax = handler;
    } else {
        g_eax = 0;
    }
    g_esp += 4;
}

static void dll_on_exit(void) {
    uint32_t handler = A32(0), first = A32(1), end = A32(2);
    g_eax = 0;
    if (handler && first && end && MEM32(first) && MEM32(end) >= MEM32(first)) {
        uint32_t length = MEM32(end) - MEM32(first);
        if (length % 4u == 0 && length <= UINT32_MAX - 4u) {
            uint32_t *table = realloc(hle_ptr(MEM32(first)), length + 4u);
            if (table) {
                table[length / 4u] = handler;
                MEM32(first) = hle_va(table);
                MEM32(end) = hle_va(table) + length + 4u;
                g_eax = handler;
            }
        }
    }
    g_esp += 4;
}

static void exception_prolog(void) {
    // VC6 passes the handler in EAX. The return slot becomes the saved EBP.
    // https://github.com/wine-mirror/wine/blob/master/dlls/msvcrt/except_i386.c
    uint32_t saved_ebp = g_ebp;
    uint32_t handler = g_eax;
    g_ebp = g_esp;
    g_eax = MEM32(g_esp);
    g_esp -= 12;
    MEM32(g_ebp) = saved_ebp;
    MEM32(g_esp) = MEM32(g_fs_base);
    MEM32(g_esp + 4) = handler;
    MEM32(g_esp + 8) = UINT32_MAX;
    MEM32(g_fs_base) = g_esp;
}

static void seed_random(void) {
    random_seed = MEM32(g_esp + 4);
    g_esp += 4;
}

static void next_random(void) {
    random_seed = random_seed * 214013u + 2531011u;
    g_eax = (random_seed >> 16) & 0x7fffu;
    g_esp += 4;
}

static void calloc_memory(void) {
    uint32_t count = MEM32(g_esp + 4);
    uint32_t size = MEM32(g_esp + 8);
    void *block = calloc(count, size);
    uintptr_t address = (uintptr_t)block;
    g_eax = 0;
    if (block) {
        if (address < guest_size) abort();
        g_eax = address;
    }
    g_esp += 4;
}

static void release_memory(void) {
    uint32_t offset = MEM32(g_esp + 4);
    if (offset) {
        if (offset < guest_size) abort();
        free((void *)ADDR(offset));
    }
    g_esp += 4;
}

static void format_string(void) {
    uint32_t destination = MEM32(g_esp + 4);
    const char *format = (const char *)ADDR(MEM32(g_esp + 8));
    char output[4096];
    int count = hle_guest_format(output, sizeof(output), format, g_esp + 12);
    if (count < 0 || count >= sizeof(output) - 1) missing_import("CRT format exceeds probe capacity");
    memcpy((void *)ADDR(destination), output, count + 1);
    g_eax = (uint32_t)count;
    g_esp += 4;
}

static void copy_string(void) {
    uint32_t destination = MEM32(g_esp + 4);
    uint32_t source = MEM32(g_esp + 8);
    strcpy((char *)ADDR(destination), (const char *)ADDR(source));
    g_eax = destination;
    g_esp += 4;
}

static void string_length(void) {
    g_eax = strlen((const char *)ADDR(MEM32(g_esp + 4)));
    g_esp += 4;
}

static void compare_string(void) {
    g_eax = strcmp((const char *)ADDR(MEM32(g_esp + 4)), (const char *)ADDR(MEM32(g_esp + 8)));
    g_esp += 4;
}

static void append_string(void) {
    uint32_t destination = MEM32(g_esp + 4);
    uint32_t source = MEM32(g_esp + 8);
    strcat((char *)ADDR(destination), (const char *)ADDR(source));
    g_eax = destination;
    g_esp += 4;
}

static void set_memory(void) {
    uint32_t destination = MEM32(g_esp + 4);
    memset((void *)ADDR(destination), (int)MEM32(g_esp + 8), MEM32(g_esp + 12));
    g_eax = destination;
    g_esp += 4;
}

static void register_signal(void) {
    uint32_t number = MEM32(g_esp + 4);
    uint32_t handler = MEM32(g_esp + 8);
    if (number >= sizeof(signal_handlers) / sizeof(*signal_handlers)) {
        g_eax = UINT32_MAX;
    } else {
        g_eax = signal_handlers[number];
        signal_handlers[number] = handler;
    }
    g_esp += 4;
}


static void guest_time(void) {
    uint32_t result = MEM32(g_esp + 4);
    g_eax = (uint32_t)time(NULL);
    if (result) MEM32(result) = g_eax;
    g_esp += 4;
}
static void create_information_context(void) {
    const char *driver = ASTR(0);
    if (driver && strcasecmp(driver, "DISPLAY")) RET(0, 4);
    uint32_t context = hle_call_guest(hle_resolve("CreateCompatibleDC"), 1, (uint32_t[]){0});
    RET(context, 4);
}
static void get_system_language(void) {
    RET(0x0409, 0);
}

static void set_map_mode(void) {
    // The shared rasterizer works in MM_TEXT, one logical unit per pixel.
    RET(A32(0) && A32(1) == 1 ? 1 : 0, 2);
}

static void create_dibitmap(void) {
    uint32_t flags = A32(2), source = A32(3);
    uint32_t info = A32(4) ? A32(4) : A32(1);
    bool initialize = flags & 4u; /* CBM_INIT */
    if (!info || A32(5) || (flags & ~4u) || (initialize && !source)) RET(0, 6);
    int32_t width = (int32_t)MEM32(info + 4), height = (int32_t)MEM32(info + 8);
    uint32_t bpp = MEM16(info + 14), compression = MEM32(info + 16);
    if (MEM32(info) < 40 || MEM16(info + 12) != 1 || width <= 0 || width > 16384 ||
        height == 0 || height < -16384 || height > 16384 || (bpp != 8 && bpp != 16 && bpp != 32) ||
        (compression != 0 && !(compression == 3 && bpp == 16))) RET(0, 6);
    uint32_t pitch = ((uint32_t)width * bpp + 31) / 32 * 4;
    uint32_t rows = height < 0 ? (uint32_t)(-height) : (uint32_t)height;
    uint32_t *pixels = NULL;
    uint32_t bitmap = hle_gdi_dib_section(hle_ptr(info), &pixels);
    if (bitmap && pixels && initialize) memcpy(pixels, hle_ptr(source), (size_t)pitch * rows);
    RET(bitmap, 6);
}

static void get_dialog_integer(void) {
    uint32_t child = hle_dialog_item(A32(0), A32(1));
    uint32_t translated = A32(2);
    if (translated) MEM32(translated) = 0;
    if (!child) RET(0, 4);
    uint32_t scratch = hle_scratch_mark();
    uint32_t buffer = hle_scratch(64);
    MEM8(buffer) = 0;
    hle_send(child, 0x000d, 64, buffer); /* WM_GETTEXT */
    const unsigned char *text = hle_ptr(buffer);
    while (isspace(*text)) text++;
    bool negative = A32(3) && *text == '-';
    if (negative) text++;
    uint64_t value = 0;
    uint64_t maximum = A32(3) ? (uint64_t)INT32_MAX + negative : UINT32_MAX;
    bool valid = isdigit(*text);
    while (isdigit(*text) && value <= maximum) value = value * 10 + (*text++ - '0');
    hle_scratch_release(scratch);
    if (!valid || value > maximum) RET(0, 4);
    if (translated) MEM32(translated) = 1;
    RET(negative ? 0u - (uint32_t)value : (uint32_t)value, 4);
}

static void set_dialog_integer(void) {
    uint32_t child = hle_dialog_item(A32(0), A32(1));
    if (!child) RET(0, 4);
    char text[16];
    if (A32(3)) snprintf(text, sizeof text, "%d", (int32_t)A32(2));
    else snprintf(text, sizeof text, "%u", A32(2));
    uint32_t scratch = hle_scratch_mark();
    uint32_t buffer = hle_scratch_copy(text, strlen(text) + 1);
    uint32_t result = hle_send(child, 0x000c, 0, buffer); /* WM_SETTEXT */
    hle_scratch_release(scratch);
    RET(result, 4);
}
static void find_string_char(void) {
    g_eax = hle_va(strchr(ASTR(0), A32(1)));
    g_esp += 4;
}

static void enumerate_windows(void) {
    uint32_t callback = A32(0), argument = A32(1);
    if (!callback) RET(0, 2);
    uint32_t windows[256];
    size_t count = 0;
    uint32_t next = hle_call_guest(hle_resolve("GetTopWindow"), 1, (uint32_t[]){0});
    while (next && count < sizeof(windows) / sizeof(*windows)) {
        windows[count++] = next;
        next = hle_call_guest(hle_resolve("GetWindow"), 2, (uint32_t[]){next, 2});
    }
    if (next) missing_import("EnumWindows window count exceeds probe capacity");
    for (size_t i = 0; i < count; i++) {
        if (hle_is_window(windows[i]) &&
            !hle_call_guest(callback, 2, (uint32_t[]){windows[i], argument})) RET(0, 2);
    }
    RET(1, 2);
}

static void accept_file_drops(void) {
    const uint32_t exstyle_index = (uint32_t)-20;
    const uint32_t accept_files = 0x10;
    uint32_t window = A32(0);
    if (hle_is_window(window)) {
        uint32_t style = hle_call_guest(hle_resolve("GetWindowLongA"), 2,
                                         (uint32_t[]){window, exstyle_index});
        style = A32(1) ? style | accept_files : style & ~accept_files;
        hle_call_guest(hle_resolve("SetWindowLongA"), 3, (uint32_t[]){window, exstyle_index, style});
    }
    g_esp += 12;
}

static void is_iconic(void) {
    const uint32_t minimized = 0x20000000u;
    RET((hle_window_style(A32(0)) & minimized) != 0, 1);
}

static void is_zoomed(void) {
    const uint32_t maximized = 0x01000000u;
    RET((hle_window_style(A32(0)) & maximized) != 0, 1);
}

static void begin_thread(void) {
    uint32_t start = A32(0), stack_size = A32(1), parameter = A32(2);
    uint32_t arguments[] = {0, stack_size, start, parameter, 0, 0};
    uint32_t thread = start ? hle_call_guest(hle_resolve("CreateThread"), 6, arguments) : 0;
    g_eax = thread ? thread : UINT32_MAX;
    g_esp += 4;
}

static struct directory_watch {
    uint32_t event;
    uint32_t signature;
    char path[1024];
} directory_watches[16];

static bool directory_signature(const char *path, uint32_t *signature) {
    DIR *directory = opendir(path);
    if (!directory) return false;
    uint32_t digest = 0;
    for (struct dirent *entry = readdir(directory); entry; entry = readdir(directory)) {
        const unsigned char *name = (const unsigned char *)entry->d_name;
        if (!strcmp(entry->d_name, ".") || !strcmp(entry->d_name, "..")) continue;
        uint32_t hash = 2166136261u;
        for (; *name; name++) hash = (hash ^ *name) * 16777619u;
        digest += hash;
    }
    closedir(directory);
    *signature = digest;
    return true;
}

void __real_hle_path_changed(void);

void __wrap_hle_path_changed(void) {
    __real_hle_path_changed();
    for (size_t i = 0; i < sizeof(directory_watches) / sizeof(*directory_watches); i++) {
        struct directory_watch *watch = &directory_watches[i];
        if (!watch->event) continue;
        uint32_t signature;
        if (!directory_signature(watch->path, &signature) || signature != watch->signature) {
            hle_call_guest(hle_resolve("SetEvent"), 1, &watch->event);
        }
    }
}

static void watch_directory(void) {
    if (!ASTR(0) || A32(1) || A32(2) != 1) { // One directory, FILE_NOTIFY_CHANGE_FILE_NAME.
        hle_set_last_error(87);
        RET(UINT32_MAX, 3);
    }
    for (size_t i = 0; i < sizeof(directory_watches) / sizeof(*directory_watches); i++) {
        struct directory_watch *watch = &directory_watches[i];
        if (watch->event) continue;
        if (!hle_host_path(ASTR(0), watch->path, sizeof(watch->path)) ||
            !directory_signature(watch->path, &watch->signature)) {
            hle_set_last_error(3);
            RET(UINT32_MAX, 3);
        }
        watch->event = hle_call_guest(hle_resolve("CreateEventA"), 4, (uint32_t[]){0, 1, 0, 0});
        if (watch->event) RET(watch->event, 3);
        break;
    }
    hle_set_last_error(4);
    RET(UINT32_MAX, 3);
}

static void close_directory_watch(void) {
    uint32_t event = A32(0);
    for (size_t i = 0; event && i < sizeof(directory_watches) / sizeof(*directory_watches); i++) {
        struct directory_watch *watch = &directory_watches[i];
        if (watch->event != event) continue;
        watch->event = 0;
        RET(hle_call_guest(hle_resolve("CloseHandle"), 1, &event), 1);
    }
    hle_set_last_error(6);
    RET(0, 1);
}

static void write_clock(uint32_t target, const struct tm *clock) {
    const int32_t fields[] = {
        clock->tm_sec, clock->tm_min, clock->tm_hour, clock->tm_mday, clock->tm_mon,
        clock->tm_year, clock->tm_wday, clock->tm_yday, clock->tm_isdst,
    };
    memcpy(hle_ptr(target), fields, sizeof(fields));
}

static void guest_localtime(void) {
    time_t timestamp = (int32_t)MEM32(A32(0));
    struct tm clock;
    g_eax = localtime_r(&timestamp, &clock) ? crt_base + 128u : 0;
    if (g_eax) write_clock(g_eax, &clock);
    g_esp += 4;
}

static void guest_mktime(void) {
    uint32_t source = A32(0);
    g_eax = UINT32_MAX;
    if (source) {
        struct tm clock = {
            .tm_sec = (int32_t)MEM32(source), .tm_min = (int32_t)MEM32(source + 4),
            .tm_hour = (int32_t)MEM32(source + 8), .tm_mday = (int32_t)MEM32(source + 12),
            .tm_mon = (int32_t)MEM32(source + 16), .tm_year = (int32_t)MEM32(source + 20),
            .tm_isdst = (int32_t)MEM32(source + 32),
        };
        time_t result = mktime(&clock);
        if (result >= 0 && result <= INT32_MAX) {
            write_clock(source, &clock);
            g_eax = (uint32_t)result;
        }
    }
    g_esp += 4;
}

static void guest_difftime(void) {
    fp_push_impl(g_st, &g_fp_top, difftime((int32_t)A32(0), (int32_t)A32(1)));
    g_esp += 4;
}

static void find_last_string_char(void) {
    g_eax = hle_va(strrchr(ASTR(0), A32(1)));
    g_esp += 4;
}

static void compare_case_insensitive(void) {
    g_eax = strcasecmp(ASTR(0), ASTR(1));
    g_esp += 4;
}

static void compare_string_prefix(void) {
    g_eax = strncmp(ASTR(0), ASTR(1), A32(2));
    g_esp += 4;
}

static void compare_case_insensitive_prefix(void) {
    g_eax = strncasecmp(ASTR(0), ASTR(1), A32(2));
    g_esp += 4;
}

static void upper_character(void) {
    int character = (int32_t)A32(0);
    g_eax = toupper(character == EOF ? EOF : (unsigned char)character);
    g_esp += 4;
}

static void lower_character(void) {
    int character = (int32_t)A32(0);
    g_eax = tolower(character == EOF ? EOF : (unsigned char)character);
    g_esp += 4;
}

static void is_space_character(void) {
    g_eax = A32(0) <= UCHAR_MAX && isspace((unsigned char)A32(0)) ? 0x08 : 0;
    g_esp += 4;
}

static void is_digit_character(void) {
    g_eax = A32(0) <= UCHAR_MAX && isdigit((unsigned char)A32(0)) ? 0x04 : 0;
    g_esp += 4;
}

static void parse_decimal_integer(void) {
    g_eax = (uint32_t)strtol(ASTR(0), NULL, 10);
    g_esp += 4;
}

static void format_argument_list(void) {
    g_eax = hle_guest_format(ASTR(0), 1024, ASTR(1), A32(2));
    g_esp += 4;
}

static void integer_to_string(void) {
    uint32_t value = A32(0), radix = A32(2);
    char *target = ASTR(1);
    g_eax = 0;
    if (target && radix >= 2 && radix <= 36) {
        if (radix == 10 && (int32_t)value < 0) {
            *target++ = '-';
            value = 0u - value;
        }
        char reversed[33];
        size_t length = 0;
        do {
            reversed[length++] = "0123456789abcdefghijklmnopqrstuvwxyz"[value % radix];
            value /= radix;
        } while (value);
        while (length) *target++ = reversed[--length];
        *target = 0;
        g_eax = A32(1);
    }
    g_esp += 4;
}

static void absolute_integer(void) {
    uint32_t value = A32(0);
    g_eax = (int32_t)value < 0 ? 0u - value : value;
    g_esp += 4;
}

static void parse_long(void) {
    char *end = ASTR(0);
    g_eax = (uint32_t)strtol(ASTR(0), &end, (int)A32(2));
    if (A32(1)) MEM32(A32(1)) = hle_va(end);
    g_esp += 4;
}

static void parse_unsigned_long(void) {
    char *end = ASTR(0);
    g_eax = (uint32_t)strtoul(ASTR(0), &end, (int)A32(2));
    if (A32(1)) MEM32(A32(1)) = hle_va(end);
    g_esp += 4;
}

static void parse_double(void) {
    char *end;
    double value = strtod(ASTR(0), &end);
    if (A32(1)) MEM32(A32(1)) = hle_va(end);
    fp_push_impl(g_st, &g_fp_top, value);
    g_esp += 4;
}

static void crt_errno(void) {
    g_eax = hle_va(&errno);
    g_esp += 4;
}

static void copy_bytes(void) {
    g_eax = hle_va(memcpy(APTR(0), APTR(1), A32(2)));
    g_esp += 4;
}

static void compare_bytes(void) {
    g_eax = memcmp(APTR(0), APTR(1), A32(2));
    g_esp += 4;
}
static void open_file(void) {
    const char *name = ASTR(0);
    const char *mode = ASTR(1);
    char path[2048];
    int writing = strpbrk(mode, "wa+") != NULL;
    int available = writing ? hle_host_path_for_write(name, path, sizeof(path), strchr(mode, 'w') == NULL)
                            : hle_host_path(name, path, sizeof(path));
    FILE *file = available ? fopen(path, mode) : NULL;
    if (file && writing) hle_path_changed();
    fprintf(stderr, "[petz2] fopen %s (%s): %s\n", name, mode, file ? "opened" : "unavailable");
    g_eax = (uintptr_t)file;
    g_esp += 4;
}

static void close_file(void) {
    g_eax = fclose(APTR(0));
    g_esp += 4;
}

static void read_file(void) {
    g_eax = fread(APTR(0), A32(1), A32(2), APTR(3));
    g_esp += 4;
}

static void seek_file(void) {
    g_eax = fseek(APTR(0), (int32_t)A32(1), A32(2));
    g_esp += 4;
}

static void tell_file(void) {
    g_eax = ftell(APTR(0));
    g_esp += 4;
}
static void truncate_float(void) {
    double number = fp_pop_impl(g_st, &g_fp_top);
    int64_t result = number >= -0x1p63 && number < 0x1p63 ? (int64_t)number : INT64_MIN;
    g_eax = (uint32_t)result;
    g_edx = (uint32_t)((uint64_t)result >> 32);
    g_esp += 4;
}
static void read_line(void) {
    g_eax = hle_va(fgets(APTR(0), A32(1), APTR(2)));
    g_esp += 4;
}

static void dynamic_cast_guest(void) {
    uint32_t object = A32(0), target = A32(3);
    g_eax = 0;
    if (!object) {
        g_esp += 4;
        return;
    }
    uint32_t vfptr = object + A32(1);
    uint32_t locator = MEM32(MEM32(vfptr) - 4);
    uint32_t complete = vfptr - MEM32(locator + 4);
    uint32_t hierarchy = MEM32(locator + 16);
    uint32_t count = MEM32(hierarchy + 8), bases = MEM32(hierarchy + 12);
    if (!target || count > 256) missing_import("Petz II RTTI hierarchy");
    for (uint32_t i = 0; i < count; i++) {
        uint32_t descriptor = MEM32(bases + 4 * i), type = MEM32(descriptor);
        if (type != target && (!type || strcmp(hle_ptr(type + 8), hle_ptr(target + 8)))) continue;
        uint32_t address = complete;
        int32_t virtual_base = MEM32(descriptor + 12);
        if (virtual_base != -1) {
            address += virtual_base;
            address += MEM32(MEM32(address) + MEM32(descriptor + 16));
        }
        address += MEM32(descriptor + 8);
        if (g_eax && g_eax != address) missing_import("Petz II ambiguous dynamic cast");
        g_eax = address;
    }
    if (!g_eax && A32(4)) missing_import("Petz II bad_cast exception");
    g_esp += 4;
}

static double double_argument(uint32_t offset) {
    double value;
    memcpy(&value, (const void *)ADDR(g_esp + offset), sizeof(value));
    return value;
}

#define MATH_UNARY(name) \
    static void guest_##name(void) { \
        fp_push_impl(g_st, &g_fp_top, name(double_argument(4))); \
        g_esp += 4; \
    }
MATH_UNARY(acos)
MATH_UNARY(asin)
MATH_UNARY(cos)
MATH_UNARY(fabs)
MATH_UNARY(floor)
MATH_UNARY(sin)
MATH_UNARY(sqrt)
MATH_UNARY(tan)
#undef MATH_UNARY

static void guest_atan2(void) {
    fp_push_impl(g_st, &g_fp_top, atan2(double_argument(4), double_argument(12)));
    g_esp += 4;
}

static void guest_pow(void) {
    fp_push_impl(g_st, &g_fp_top, pow(double_argument(4), double_argument(12)));
    g_esp += 4;
}

static void write_file(void) {
    g_eax = fwrite(APTR(0), A32(1), A32(2), APTR(3));
    g_esp += 4;
}
static void scan_string(void) {
    const char *format = ASTR(1);
    size_t assignments = 0;
    for (const char *cursor = format; *cursor; cursor++) {
        if (*cursor != '%' || !cursor[1]) continue;
        cursor++;
        if (*cursor != '%' && *cursor != '*') assignments++;
    }
    if (assignments > 20) missing_import("sscanf requires more than twenty destinations");
    g_eax = sscanf(ASTR(0), format, APTR(2), APTR(3), APTR(4), APTR(5), APTR(6),
                   APTR(7), APTR(8), APTR(9), APTR(10), APTR(11), APTR(12), APTR(13),
                   APTR(14), APTR(15), APTR(16), APTR(17), APTR(18), APTR(19), APTR(20), APTR(21));
    g_esp += 4;
}
static uint32_t resource_modules[9];
#define VERSION_EXPORT(slot) static void version_##slot(void) { RET(MEM32(resource_modules[slot] + 0x3010u), 0); }
VERSION_EXPORT(0)
VERSION_EXPORT(1)
VERSION_EXPORT(2)
VERSION_EXPORT(3)
VERSION_EXPORT(4)
VERSION_EXPORT(5)
VERSION_EXPORT(6)
VERSION_EXPORT(7)
VERSION_EXPORT(8)
#undef VERSION_EXPORT

static const char *const resource_banks[][2] = {
    {"Petz II Rez.dll"}, {"Petz II RezX.dll"}, {"Petz II Snd.dll"}, {"Petz II SndX.dll"},
    {"Catz II Rez.dll", "Dogz II Rez.dll"},
    {"Catz II RezX.dll", "Dogz II RezX.dll"},
    {"Catz II Snd.dll", "Dogz II Snd.dll"},
    {"Catz II SndX.dll", "Dogz II SndX.dll"},
    {"Intro Retail.dll"},
};
static const char *resource_exports[] = {
    "PetzIIVersion0", "PetzIIVersion1", "PetzIIVersion2", "PetzIIVersion3",
    "PetzIIVersion4", "PetzIIVersion5", "PetzIIVersion6", "PetzIIVersion7", "PetzIIVersion8",
};

static void get_proc_address(void) {
    uint32_t module = A32(0);
    uint32_t name = A32(1);
    uint32_t native_export = petz2_content_export(module, name);
    if (native_export) RET(native_export, 2);
    if (module && name >= 0x10000u && !strcmp((const char *)hle_ptr(name), "GetDLLVersion")) {
        uint32_t mark = hle_scratch_mark();
        uint32_t path = hle_scratch(512);
        uint32_t args[] = {module, path, 512};
        uint32_t size = hle_call_guest(hle_resolve("GetModuleFileNameA"), 3, args);
        const char *file = hle_ptr(path);
        const char *slash = strrchr(file, '\\');
        if (slash) file = slash + 1;
        for (size_t i = 0; size && i < sizeof(resource_banks) / sizeof(*resource_banks); i++) {
            if (strcasecmp(file, resource_banks[i][0]) &&
                (!resource_banks[i][1] || strcasecmp(file, resource_banks[i][1]))) continue;
            // These stock resource DLLs export the same read-only accessor.
            // Execute its statically checked MOV EAX, [module+0x3010]; RET.
            if (MEM8(module + 0x1008) != 0xa1 || MEM32(module + 0x1009) != module + 0x3010 ||
                MEM8(module + 0x100d) != 0xc3) missing_import("Petz II resource DLL version differs");
            resource_modules[i] = module;
            hle_scratch_release(mark);
            RET(hle_resolve(resource_exports[i]), 2);
        }
        hle_scratch_release(mark);
    }
    for (const win32hle_shim *shim = win32hle_module; shim->name; shim++) {
        if (!strcmp(shim->name, "GetProcAddress")) { shim->fn(); return; }
    }
    missing_import("GetProcAddress");
}

static void load_library(void) {
    uint32_t module = petz2_load_content(ASTR(0), crt_base);
    if (module) RET(module, 1);
    for (const win32hle_shim *shim = win32hle_module; shim->name; shim++) {
        if (!strcmp(shim->name, "LoadLibraryA")) { shim->fn(); return; }
    }
    missing_import("LoadLibraryA");
}

static void disable_thread_library_calls(void) {
    // The catalog rejects TLS-bearing content. Other modules use the regular host.
    RET(petz2_content_handle(A32(0)), 1);
}

static void allocate_memory(void) {
    g_eax = hle_va(malloc(A32(0)));
    g_esp += 4;
}

static void load_library_data(void) {
    uint32_t arguments[] = {A32(0)};
    uint32_t options = A32(2);
    if (A32(1) || options & ~3u) missing_import("LoadLibraryExA mode");
    uint32_t module = hle_call_guest(hle_resolve("LoadLibraryA"), 1, arguments);
    RET(module, 3);
}

static const win32hle_shim petz2_shims[] = {
    {"__p__fmode", fmode_address},
    {"__p__commode", commode_address},
    {"__set_app_type", set_app_type},
    {"__getmainargs", get_main_args},
    {"__p__acmdln", command_line_address},
    {"_controlfp", control_fp},
    {"_initterm", init_term},
    {"_onexit", on_exit},
    {"__dllonexit", dll_on_exit},
    {"_EH_prolog", exception_prolog},
    {"_CxxThrowException", petz2_dispatch_cxx_throw},
    {"??0exception@@QAE@XZ", make_cpp_exception},
    {"??0exception@@QAE@ABV0@@Z", copy_cpp_exception},
    {"??1exception@@UAE@XZ", destroy_cpp_exception},
    {"?what@exception@@UBEPBDXZ", cpp_exception_message},
    {"PetzIIExceptionDelete", delete_cpp_exception},
    {"srand", seed_random},
    {"rand", next_random},
    {"calloc", calloc_memory},
    {"malloc", allocate_memory},
    {"??2@YAPAXI@Z", allocate_memory},
    {"free", release_memory},
    {"??3@YAXPAX@Z", release_memory},
    {"sprintf", format_string},
    {"vsprintf", format_argument_list},
    {"_itoa", integer_to_string},
    {"strcpy", copy_string},
    {"strlen", string_length},
    {"strcmp", compare_string},
    {"strcat", append_string},
    {"memset", set_memory},
    {"signal", register_signal},
    {"time", guest_time},
    {"localtime", guest_localtime},
    {"mktime", guest_mktime},
    {"difftime", guest_difftime},
    {"CreateICA", create_information_context},
    {"GetSystemDefaultLangID", get_system_language},
    {"SetMapMode", set_map_mode},
    {"CreateDIBitmap", create_dibitmap},
    {"GetDlgItemInt", get_dialog_integer},
    {"SetDlgItemInt", set_dialog_integer},
    {"EnumWindows", enumerate_windows},
    {"DragAcceptFiles", accept_file_drops},
    {"IsIconic", is_iconic},
    {"IsZoomed", is_zoomed},
    {"_beginthread", begin_thread},
    {"FindFirstChangeNotificationA", watch_directory},
    {"FindCloseChangeNotification", close_directory_watch},
    {"strchr", find_string_char},
    {"strrchr", find_last_string_char},
    {"_stricmp", compare_case_insensitive},
    {"strncmp", compare_string_prefix},
    {"_strnicmp", compare_case_insensitive_prefix},
    {"toupper", upper_character},
    {"tolower", lower_character},
    {"isspace", is_space_character},
    {"isdigit", is_digit_character},
    {"atoi", parse_decimal_integer},
    {"atol", parse_decimal_integer},
    {"abs", absolute_integer},
    {"strtol", parse_long},
    {"strtoul", parse_unsigned_long},
    {"strtod", parse_double},
    {"_errno", crt_errno},
    {"memcpy", copy_bytes},
    {"memcmp", compare_bytes},
    {"fopen", open_file},
    {"fclose", close_file},
    {"fread", read_file},
    {"fseek", seek_file},
    {"ftell", tell_file},
    {"_ftol", truncate_float},
    {"acos", guest_acos}, {"asin", guest_asin}, {"atan2", guest_atan2},
    {"cos", guest_cos}, {"fabs", guest_fabs}, {"floor", guest_floor}, {"pow", guest_pow},
    {"sin", guest_sin}, {"sqrt", guest_sqrt}, {"tan", guest_tan},
    {"fgets", read_line},
    {"__RTDynamicCast", dynamic_cast_guest},
    {"fwrite", write_file},
    {"sscanf", scan_string},
    {"GetProcAddress", get_proc_address},
    {"LoadLibraryA", load_library},
    {"LoadLibraryExA", load_library_data},
    {"DisableThreadLibraryCalls", disable_thread_library_calls},
    {"PetzIIVersion0", version_0},
    {"PetzIIVersion1", version_1},
    {"PetzIIVersion2", version_2},
    {"PetzIIVersion3", version_3},
    {"PetzIIVersion4", version_4},
    {"PetzIIVersion5", version_5},
    {"PetzIIVersion6", version_6},
    {"PetzIIVersion7", version_7},
    {"PetzIIVersion8", version_8},
    {"GetSystemMetrics", get_system_metrics},
    {0, 0},
};

int main(void) {
    if (hle_vm_reserve(crt_base, 0x10000u) != crt_base) return 64;
    static const char filename[] = "Petz II.exe";
    MEM32(crt_base + 16) = crt_base + 80;
    memcpy((void *)ADDR(crt_base + 80), "\"Petz II.exe\"", sizeof("\"Petz II.exe\""));
    MEM32(crt_base + 20) = crt_base + 32;
    MEM32(crt_base + 64) = 0x0009001fu;
    memcpy((void *)ADDR(crt_base + 32), filename, sizeof(filename));
    eh32_standalone_init();
    petz2_register_audio();
    win32hle_register(petz2_shims);
    recomp_host_init();
    initialize_cpp_exception_vtable();
    if (recomp_host_boot_permissive("/Petz II.exe")) return 65;
    MEM32(0x00517960) = crt_base;
    petz2_bind_runtime(crt_base);
    static uint8_t desktop[screen_width * screen_height * 4];
    hle_gdi_window_surface(desktop, screen_width, screen_height, screen_width * 4, 32);
    if (hle_screen_open("Petz II", 0, 0)) return 66;
    return recomp_host_run();
}
