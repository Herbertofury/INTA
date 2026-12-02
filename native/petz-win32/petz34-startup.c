/* Win32 startup bindings around the original ahead-of-time Petz 3/4 engine. */
#include <ctype.h>
#include <errno.h>
#include <limits.h>
#include <math.h>
#include <stdio.h>
#include <string.h>
#include <strings.h>
#include <time.h>
#include <emscripten/heap.h>
#include "win32hle.h"
#include "host.h"
#include "petz34-image.h"
#ifdef PETZ_NATIVE_CONTENT
#include "petz2-content.h"
#endif

enum { crt_base = 0x00900000 };
void eh32_standalone_init(void);
void petz2_dispatch_cxx_throw(void);
#ifdef PETZ_NATIVE_AUDIO
void petz2_register_audio(void);
#endif
static uint32_t on_exit_handlers[64];
static size_t on_exit_count;
static uint32_t random_seed = 1;
static _Thread_local uint32_t array_comparator;

static void set_app_type(void) { MEM32(crt_base + 4) = A32(0); RET(0, 0); }
static void fmode_address(void) { RET(crt_base + 8, 0); }
static void commode_address(void) { RET(crt_base + 12, 0); }
static void math_error_handler(void) { MEM32(crt_base + 72) = A32(0); RET(0, 0); }

static void main_arguments(void) {
    MEM32(A32(0)) = 1;
    MEM32(A32(1)) = crt_base + 20;
    MEM32(A32(2)) = crt_base + 28;
    RET(0, 0);
}

static void initialize_constructors(void) {
    const uint32_t first = A32(0), end = A32(1);
    int in_image = first >= PETZ_IMAGE_BASE && end <= PETZ_IMAGE_BASE + PETZ_IMAGE_SIZE;
#ifdef PETZ_NATIVE_CONTENT
    if (!in_image) in_image = petz2_content_range(first, end);
#endif
    if (first > end || !in_image)
        hle_fatal("Original CRT constructor table is outside the qualified image");
    for (uint32_t slot = first; slot < end; slot += 4) {
        const uint32_t constructor = MEM32(slot);
        if (constructor) hle_call_guest(constructor, 0, NULL);
    }
    RET(0, 0);
}

static void control_fp(void) {
    const uint32_t mask = A32(1) & 0x030b031fu;
    const uint32_t value = (MEM32(crt_base + 64) & ~mask) | (A32(0) & mask);
    MEM32(crt_base + 64) = value;
    RET(value, 0);
}

static void add_exit_handler(void) {
    const uint32_t handler = A32(0);
    if (!handler || on_exit_count >= sizeof on_exit_handlers / sizeof on_exit_handlers[0]) RET(0, 0);
    on_exit_handlers[on_exit_count++] = handler;
    RET(handler, 0);
}

static void exit_process(void) {
    const uint32_t code = A32(0);
    while (on_exit_count) hle_call_guest(on_exit_handlers[--on_exit_count], 0, NULL);
    exit(code);
}

static void allocate_memory(void) { RET((uintptr_t)calloc(A32(0), A32(1)), 0); }
static void allocate_uninitialized(void) { RETP(malloc(A32(0)), 0); }
static void release_memory(void) { free(hle_ptr(A32(0))); RET(0, 0); }
static void move_memory(void) { RET((uintptr_t)memmove(hle_ptr(A32(0)), hle_ptr(A32(1)), A32(2)), 0); }

static void begin_thread(void) {
    const uint32_t start = A32(0), stack_size = A32(1), parameter = A32(2);
    const uint32_t arguments[] = {0, stack_size, start, parameter, 0, 0};
    const uint32_t thread = start ? hle_call_guest(hle_resolve("CreateThread"), 6, arguments) : 0;
    RET(thread ? thread : UINT32_MAX, 0);
}

static int guest_range(uint32_t address, size_t bytes) {
    const size_t heap = emscripten_get_heap_size();
    return address >= 0x10000 && address <= heap && bytes <= heap - address;
}

static char *guest_string(uint32_t address, size_t limit) {
    if (!guest_range(address, 1)) hle_fatal("Invalid original Petz string pointer");
    const size_t available = emscripten_get_heap_size() - address;
    char *string = hle_ptr(address);
    if (limit > available && !memchr(string, 0, available)) hle_fatal("Unterminated original Petz string");
    return string;
}

#ifdef PETZ34_NATIVE_FILES
#include "petz34-crt-files.inc"
#endif

static void compare_ignore_case(void) { RET(strcasecmp(guest_string(A32(0), SIZE_MAX), guest_string(A32(1), SIZE_MAX)), 0); }
static void search_character(void) { RETP(strchr(guest_string(A32(0), SIZE_MAX), A32(1)), 0); }
static void search_last_character(void) { RETP(strrchr(guest_string(A32(0), SIZE_MAX), A32(1)), 0); }
static void search_string(void) { RETP(strstr(guest_string(A32(0), SIZE_MAX), guest_string(A32(1), SIZE_MAX)), 0); }
static void string_accept_span(void) { RET(strspn(guest_string(A32(0), SIZE_MAX), guest_string(A32(1), SIZE_MAX)), 0); }
static void string_reject_span(void) { RET(strcspn(guest_string(A32(0), SIZE_MAX), guest_string(A32(1), SIZE_MAX)), 0); }

static void compare_string_prefix(void) {
    const size_t count = A32(2);
    if (!count) RET(0, 0);
    RET(strncmp(guest_string(A32(0), count), guest_string(A32(1), count), count), 0);
}

static void compare_ignore_case_prefix(void) {
    const size_t count = A32(2);
    if (!count) RET(0, 0);
    RET(strncasecmp(guest_string(A32(0), count), guest_string(A32(1), count), count), 0);
}

static void copy_string_prefix(void) {
    const uint32_t destination = A32(0), count = A32(2);
    if (!count) RET(destination, 0);
    if (!guest_range(destination, count)) hle_fatal("Invalid original Petz strncpy destination");
    RETP(strncpy(hle_ptr(destination), guest_string(A32(1), count), count), 0);
}

static void lower_string(void) {
    char *string = guest_string(A32(0), SIZE_MAX);
    for (char *cursor = string; *cursor; cursor++) *cursor = (char)tolower((unsigned char)*cursor);
    RETP(string, 0);
}

static void reverse_string(void) {
    char *string = guest_string(A32(0), SIZE_MAX);
    const size_t length = strlen(string);
    for (size_t index = 0; index < length / 2; index++) {
        const size_t opposite = length - 1 - index;
        const char original = string[index];
        string[index] = string[opposite];
        string[opposite] = original;
    }
    RETP(string, 0);
}

static void upper_character(void) {
    const int32_t character = A32(0);
    RET(toupper(character == EOF ? EOF : (unsigned char)character), 0);
}

static void lower_character(void) {
    const int32_t character = A32(0);
    RET(tolower(character == EOF ? EOF : (unsigned char)character), 0);
}

static void is_space_character(void) { RET(A32(0) <= UCHAR_MAX && isspace((int)A32(0)) ? 0x08 : 0, 0); }
static void is_digit_character(void) { RET(A32(0) <= UCHAR_MAX && isdigit((int)A32(0)) ? 0x04 : 0, 0); }
static void is_hexadecimal_character(void) { RET(A32(0) <= UCHAR_MAX && isxdigit((int)A32(0)) ? 0x80 : 0, 0); }
static void is_alphanumeric_character(void) {
    const uint32_t character = A32(0);
    if (character > UCHAR_MAX) RET(0, 0);
    if (isdigit(character)) RET(0x04, 0);
    if (isupper(character)) RET(0x101, 0);
    RET(islower(character) ? 0x102 : 0, 0);
}

static void parse_decimal_integer(void) { RET(strtol(guest_string(A32(0), SIZE_MAX), NULL, 10), 0); }

static void write_conversion_end(const char *end) {
    const uint32_t destination = A32(1);
    if (!destination) return;
    if (!guest_range(destination, 4)) hle_fatal("Invalid original Petz numeric end pointer");
    MEM32(destination) = hle_va(end);
}

static void parse_long(void) {
    const char *string = guest_string(A32(0), SIZE_MAX);
    char *end = (char *)string;
    const long value = strtol(string, &end, (int)A32(2));
    write_conversion_end(end);
    RET(value, 0);
}

static void parse_unsigned_long(void) {
    const char *string = guest_string(A32(0), SIZE_MAX);
    char *end = (char *)string;
    const unsigned long value = strtoul(string, &end, (int)A32(2));
    write_conversion_end(end);
    RET(value, 0);
}

static void parse_double(void) {
    const char *string = guest_string(A32(0), SIZE_MAX);
    char *end = (char *)string;
    const double value = strtod(string, &end);
    write_conversion_end(end);
    fp_push_impl(g_st, &g_fp_top, value);
    g_esp += 4;
}

static void crt_errno(void) { RETP(&errno, 0); }

static void integer_to_string(void) {
    static const char symbols[] = "0123456789abcdefghijklmnopqrstuvwxyz";
    uint32_t value = A32(0);
    const uint32_t target = A32(1), radix = A32(2);
    if (radix < 2 || radix > 36) RET(0, 0);
    const int negative = radix == 10 && (int32_t)value < 0;
    if (negative) value = 0u - value;
    char local[34];
    char *start = local + sizeof local - 1;
    *start = '\0';
    do {
        *--start = symbols[value % radix];
        value /= radix;
    } while (value);
    if (negative) *--start = '-';
    const size_t bytes = local + sizeof local - start;
    if (!guest_range(target, bytes)) hle_fatal("Invalid original Petz _itoa destination");
    memcpy(hle_ptr(target), start, bytes);
    RET(target, 0);
}

static int compare_guest_elements(const void *left, const void *right) {
    const uint32_t arguments[] = {hle_va(left), hle_va(right)};
    return (int32_t)hle_call_guest(array_comparator, 2, arguments);
}

static void sort_guest_array(void) {
    const uint32_t base = A32(0), count = A32(1), width = A32(2), comparator = A32(3);
    if (count < 2) RET(0, 0);
    const size_t heap = emscripten_get_heap_size();
    if (!base || !width || !comparator || base >= heap || count > (heap - base) / width)
        hle_fatal("Invalid original Petz qsort range");
    const uint32_t previous = array_comparator;
    array_comparator = comparator;
    qsort(hle_ptr(base), count, width, compare_guest_elements);
    array_comparator = previous;
    RET(0, 0);
}

static void find_guest_element(void) {
    const uint32_t key = A32(0), base = A32(1), count = A32(2), width = A32(3), comparator = A32(4);
    if (!count) RET(0, 0);
    if (!guest_range(key, 1) || !width || count > SIZE_MAX / width || !guest_range(base, (size_t)count * width) || !comparator)
        hle_fatal("Invalid original Petz bsearch range");
    const uint32_t previous = array_comparator;
    array_comparator = comparator;
    void *found = bsearch(hle_ptr(key), hle_ptr(base), count, width, compare_guest_elements);
    array_comparator = previous;
    RETP(found, 0);
}
static void seed_random(void) { random_seed = A32(0); RET(0, 0); }
static void get_random(void) {
    random_seed = random_seed * 214013u + 2531011u;
    RET((random_seed >> 16) & 0x7fffu, 0);
}

static void get_time(void) {
    const time_t now = time(NULL);
    const uint32_t seconds = now >= 0 && now <= INT32_MAX ? (uint32_t)now : UINT32_MAX;
    if (A32(0)) MEM32(A32(0)) = seconds;
    RET(seconds, 0);
}

static void write_clock(uint32_t target, const struct tm *clock) {
    const int32_t fields[] = {
        clock->tm_sec, clock->tm_min, clock->tm_hour, clock->tm_mday, clock->tm_mon,
        clock->tm_year, clock->tm_wday, clock->tm_yday, clock->tm_isdst,
    };
    memcpy(hle_ptr(target), fields, sizeof fields);
}

static void get_local_time(void) {
    static _Thread_local int32_t fields[9];
    const uint32_t input = A32(0);
    if (!input) RET(0, 0);
    const time_t timestamp = (int32_t)MEM32(input);
    struct tm clock;
    if (timestamp < 0 || !localtime_r(&timestamp, &clock)) RET(0, 0);
    const uint32_t output = hle_va(fields);
    write_clock(output, &clock);
    RET(output, 0);
}

static struct tm read_clock(uint32_t input) {
    return (struct tm){
        .tm_sec = (int32_t)MEM32(input), .tm_min = (int32_t)MEM32(input + 4),
        .tm_hour = (int32_t)MEM32(input + 8), .tm_mday = (int32_t)MEM32(input + 12),
        .tm_mon = (int32_t)MEM32(input + 16), .tm_year = (int32_t)MEM32(input + 20),
        .tm_wday = (int32_t)MEM32(input + 24), .tm_yday = (int32_t)MEM32(input + 28),
        .tm_isdst = (int32_t)MEM32(input + 32),
    };
}

static void make_local_time(void) {
    const uint32_t input = A32(0);
    if (!guest_range(input, 36)) RET(UINT32_MAX, 0);
    struct tm clock = read_clock(input);
    const time_t timestamp = mktime(&clock);
    if (timestamp < 0 || timestamp > INT32_MAX) RET(UINT32_MAX, 0);
    write_clock(input, &clock);
    RET(timestamp, 0);
}

static void format_local_time(void) {
    const uint32_t destination = A32(0), capacity = A32(1), input = A32(3);
    if (!capacity) RET(0, 0);
    if (!guest_range(destination, capacity) || !guest_range(input, 36))
        hle_fatal("Invalid original Petz strftime arguments");
    const struct tm clock = read_clock(input);
    RET(strftime(hle_ptr(destination), capacity, guest_string(A32(2), SIZE_MAX), &clock), 0);
}

static void difference_in_time(void) {
    fp_push_impl(g_st, &g_fp_top, difftime((int32_t)A32(0), (int32_t)A32(1)));
    RET(0, 0);
}

static void truncate_float(void) {
    const double value = fp_pop_impl(g_st, &g_fp_top);
    const int64_t result = value >= -0x1p63 && value < 0x1p63 ? (int64_t)value : INT64_MIN;
    g_edx = (uint32_t)((uint64_t)result >> 32);
    RET((uint32_t)result, 0);
}

static void guest_floor(void) {
    double value;
    memcpy(&value, hle_ptr(g_esp + 4), sizeof value);
    fp_push_impl(g_st, &g_fp_top, floor(value));
    g_esp += 4;
}

static void guest_intrinsic_asin(void) {
    const double value = fp_pop_impl(g_st, &g_fp_top);
    fp_push_impl(g_st, &g_fp_top, asin(value));
    g_esp += 4;
}

static void guest_intrinsic_acos(void) {
    const double value = fp_pop_impl(g_st, &g_fp_top);
    fp_push_impl(g_st, &g_fp_top, acos(value));
    g_esp += 4;
}

static void guest_intrinsic_pow(void) {
    const double exponent = fp_pop_impl(g_st, &g_fp_top);
    const double base = fp_pop_impl(g_st, &g_fp_top);
    fp_push_impl(g_st, &g_fp_top, pow(base, exponent));
    g_esp += 4;
}

static void dynamic_cast_guest(void) {
    const uint32_t object = A32(0), target = A32(3);
    if (!object) RET(0, 0);
    const uint32_t vfptr = object + A32(1);
    if (!guest_range(vfptr, 4) || !guest_range(target, 9)) hle_fatal("Invalid original C++ RTTI object or target");
    const uint32_t vtable = MEM32(vfptr);
    if (!guest_range(vtable - 4, 4)) hle_fatal("Invalid original C++ RTTI virtual table");
    const uint32_t locator = MEM32(vtable - 4);
    // The qualified x86 VC6 image uses an absolute COL v0 with no construction displacement.
    if (!guest_range(locator, 20) || MEM32(locator) != 0 || MEM32(locator + 8) != 0)
        hle_fatal("Unsupported original C++ RTTI locator layout");
    const uint32_t complete = vfptr - MEM32(locator + 4), hierarchy = MEM32(locator + 16);
    if (!guest_range(hierarchy, 16) || MEM32(hierarchy) != 0) hle_fatal("Unsupported original C++ RTTI hierarchy");
    const uint32_t count = MEM32(hierarchy + 8), bases = MEM32(hierarchy + 12);
    if (count > 256 || !guest_range(bases, 4 * count)) hle_fatal("Invalid original C++ RTTI base array");
    uint32_t cast = 0;
    for (uint32_t i = 0; i < count; i++) {
        const uint32_t descriptor = MEM32(bases + 4 * i);
        if (!guest_range(descriptor, 24)) hle_fatal("Invalid original C++ RTTI base descriptor");
        const uint32_t type = MEM32(descriptor);
        if (type != target) {
            if (!guest_range(type, 9)) continue;
            const char *source_name = hle_ptr(type + 8), *target_name = hle_ptr(target + 8);
            if (strcmp(source_name, target_name)) continue;
        }
        uint32_t address = complete;
        const int32_t virtual_base = MEM32(descriptor + 12);
        if (virtual_base != -1) {
            address += virtual_base;
            if (!guest_range(address, 4)) hle_fatal("Invalid original C++ RTTI virtual base");
            const uint32_t offset = MEM32(address) + MEM32(descriptor + 16);
            if (!guest_range(offset, 4)) hle_fatal("Invalid original C++ RTTI virtual displacement");
            address += MEM32(offset);
        }
        address += MEM32(descriptor + 8);
        if (cast && cast != address) hle_fatal("Ambiguous original C++ dynamic cast");
        cast = address;
    }
    if (!cast && A32(4)) hle_fatal("Original C++ dynamic cast requested bad_cast");
    RET(cast, 0);
}

static void create_information_context(void) {
    const char *driver = ASTR(0);
    if (driver && strcasecmp(driver, "DISPLAY")) RET(0, 4);
    const uint32_t arguments[] = {0};
    const uint32_t context = hle_call_guest(hle_resolve("CreateCompatibleDC"), 1, arguments);
    RET(context, 4);
}

static void set_map_mode(void) { RET(A32(0) && A32(1) == 1 ? 1 : 0, 2); }

static void create_uuid(void) {
    const uint32_t output = A32(0);
    if (!guest_range(output, 16)) RET(87, 1);
    const uint32_t result = hle_call_guest(hle_resolve("CoCreateGuid"), 1, &output);
    RET(result == 0 ? 0 : 1726, 1); /* RPC_S_OK / RPC_S_CALL_FAILED */
}

static void equal_uuid(void) {
    static const uint8_t nil_uuid[16];
    const uint32_t first = A32(0), second = A32(1), status = A32(2);
    const int invalid = (first && !guest_range(first, sizeof nil_uuid)) ||
                        (second && !guest_range(second, sizeof nil_uuid));
    if (guest_range(status, 4)) MEM32(status) = invalid ? 87 : 0;
    if (invalid) RET(0, 3);
    RET(memcmp(first ? hle_ptr(first) : nil_uuid,
               second ? hle_ptr(second) : nil_uuid, sizeof nil_uuid) == 0, 3);
}

static void is_iconic(void) {
    const uint32_t minimized = 0x20000000u;
    RET((hle_window_style(A32(0)) & minimized) != 0, 1);
}

static void is_zoomed(void) {
    const uint32_t maximized = 0x01000000u;
    RET((hle_window_style(A32(0)) & maximized) != 0, 1);
}

#include "petz-dialog-integer.inc"

static int placement_range(uint32_t placement) {
    return guest_range(placement, 44) && MEM32(placement) == 44;
}

static void get_window_placement(void) {
    const uint32_t window = A32(0), placement = A32(1);
    if (!placement_range(placement)) { hle_set_last_error(87); RET(0, 2); }
    int left, top, right, bottom;
    if (!hle_window_screen_rect(window, &left, &top, &right, &bottom)) {
        hle_set_last_error(1400);
        RET(0, 2);
    }
    const uint32_t style = hle_window_style(window);
    MEM32(placement + 4) = 0;
    MEM32(placement + 8) = (style & 0x20000000u) ? 2 : (style & 0x01000000u) ? 3 : 1;
    for (uint32_t offset = 12; offset < 28; offset += 4) MEM32(placement + offset) = UINT32_MAX;
    MEM32(placement + 28) = left;
    MEM32(placement + 32) = top;
    MEM32(placement + 36) = right;
    MEM32(placement + 40) = bottom;
    RET(1, 2);
}

static void set_window_placement(void) {
    const uint32_t window = A32(0), placement = A32(1);
    if (!placement_range(placement)) { hle_set_last_error(87); RET(0, 2); }
    if (!hle_is_window(window)) { hle_set_last_error(1400); RET(0, 2); }
    const uint32_t flags = MEM32(placement + 4), show = MEM32(placement + 8);
    if (flags || show > 1)
        hle_fatal("Original Petz requested unsupported window placement (flags %u, show %u)", flags, show);
    int32_t left = MEM32(placement + 28), top = MEM32(placement + 32);
    const int64_t width = (int64_t)(int32_t)MEM32(placement + 36) - left;
    const int64_t height = (int64_t)(int32_t)MEM32(placement + 40) - top;
    if (width < 0 || width > INT32_MAX || height < 0 || height > INT32_MAX) {
        hle_set_last_error(87);
        RET(0, 2);
    }
    if (hle_window_style(window) & 0x40000000u) {
        int parent_left, parent_top, parent_right, parent_bottom;
        if (hle_window_screen_rect(hle_window_parent(window), &parent_left, &parent_top, &parent_right, &parent_bottom)) {
            left = (uint32_t)left - (uint32_t)parent_left;
            top = (uint32_t)top - (uint32_t)parent_top;
        }
    }
    const uint32_t position[] = {window, 0, left, top, width, height, 0x14};
    if (!hle_call_guest(hle_resolve("SetWindowPos"), 7, position)) RET(0, 2);
    hle_call_guest(hle_resolve("ShowWindow"), 2, (const uint32_t[]){window, show});
    fprintf(stderr, "[%s] Original window placement %d,%d %dx%d (show %u)\n",
            PETZ_TITLE, left, top, (int)width, (int)height, show);
    RET(1, 2);
}

static void system_parameters(void) {
    const uint32_t rectangle = A32(2);
    if (A32(0) != 0x30 || !rectangle) { hle_set_last_error(87); RET(0, 4); }
    const uint32_t metrics = hle_resolve("GetSystemMetrics");
    MEM32(rectangle) = MEM32(rectangle + 4) = 0;
    MEM32(rectangle + 8) = hle_call_guest(metrics, 1, (const uint32_t[]){0});
    MEM32(rectangle + 12) = hle_call_guest(metrics, 1, (const uint32_t[]){1});
    RET(1, 4);
}

static void create_dibitmap(void) {
    const uint32_t header = A32(1), source = A32(3), info = A32(4);
    const size_t heap_size = emscripten_get_heap_size();
    if (!header || !info || header > heap_size - 40 || info > heap_size - 40 || A32(5)) RET(0, 6);
    const int32_t width = MEM32(header + 4), height = MEM32(header + 8);
    const uint32_t bpp = MEM16(header + 14), compression = MEM32(info + 16);
    if (width <= 0 || width > 8192 || !height || height < -8192 || height > 8192 ||
        (bpp != 1 && bpp != 4 && bpp != 8 && bpp != 16 && bpp != 24 && bpp != 32) ||
        (compression != 0 && compression != 3)) RET(0, 6);
    const uint32_t rows = height < 0 ? -height : height;
    const uint32_t size = ((width * bpp + 31) / 32) * 4 * rows;
    const int initialize = (A32(2) & 4) != 0;
    if (initialize && (!source || source > heap_size || size > heap_size - source)) RET(0, 6);
    uint32_t *pixels = NULL;
    const uint32_t bitmap = hle_gdi_dib_section(hle_ptr(info), &pixels);
    if (bitmap && pixels && initialize) memcpy(pixels, hle_ptr(source), size);
    RET(bitmap, 6);
}
static void format_guest_string(uint32_t arguments) {
    char output[4096];
    const int length = hle_guest_format(output, sizeof output, guest_string(A32(1), SIZE_MAX), arguments);
    if (length < 0 || length >= sizeof output) hle_fatal("Petz CRT format exceeds buffer capacity");
    if (!guest_range(A32(0), length + 1)) hle_fatal("Invalid original Petz format destination");
    memcpy(hle_ptr(A32(0)), output, length + 1);
    RET(length, 0);
}

static void format_string(void) { format_guest_string(g_esp + 12); }
static void format_argument_list(void) { format_guest_string(A32(2)); }

static void scan_string(void) {
    const char *format = guest_string(A32(1), SIZE_MAX);
    // The retail Petz 3 tab-separated table format passes sixteen destinations.
    void *destinations[16] = {0};
    unsigned assignments = 0;
    for (const char *token = format; *token; token++) {
        if (*token == '%' && token[1] && *++token != '%' && *token != '*') assignments++;
    }
    if (assignments > sizeof destinations / sizeof destinations[0] || !guest_range(g_esp + 12, 4 * assignments))
        hle_fatal("Unsupported original Petz sscanf argument list at %08x", g_cur_func);
    for (unsigned i = 0; i < assignments; i++) {
        const uint32_t address = A32(i + 2);
        if (!guest_range(address, 1)) hle_fatal("Invalid original Petz sscanf destination at %08x", g_cur_func);
        destinations[i] = hle_ptr(address);
    }
    RET(sscanf(guest_string(A32(0), SIZE_MAX), format,
               destinations[0], destinations[1], destinations[2], destinations[3],
               destinations[4], destinations[5], destinations[6], destinations[7],
               destinations[8], destinations[9], destinations[10], destinations[11],
               destinations[12], destinations[13], destinations[14], destinations[15]), 0);
}

static void open_file(void) {
    const char *name = ASTR(0), *mode = ASTR(1);
    char path[1024];
    const int writing = strpbrk(mode, "wa+") != NULL;
    const int available = writing ? hle_host_path_for_write(name, path, sizeof path, strchr(mode, 'w') == NULL)
                                  : hle_host_path(name, path, sizeof path);
    FILE *file = available ? fopen(path, mode) : NULL;
    if (file && writing) hle_path_changed();
    fprintf(stderr, "[%s] Original file %s: %s\n", PETZ_TITLE, name, file ? "opened" : "unavailable");
    RETP(file, 0);
}

static void close_file(void) { RET(fclose(APTR(0)), 0); }
static void read_file(void) { RET(fread(APTR(0), A32(1), A32(2), APTR(3)), 0); }
static void write_file(void) { RET(fwrite(APTR(0), A32(1), A32(2), APTR(3)), 0); }
static void seek_file(void) { RET(fseek(APTR(0), (int32_t)A32(1), A32(2)), 0); }
static void tell_file(void) { RET(ftell(APTR(0)), 0); }
static void read_file_line(void) { RETP(fgets(APTR(0), A32(1), APTR(2)), 0); }
static void read_file_character(void) { RET(fgetc(APTR(0)), 0); }

#include "petz-directory-watch.inc"

#ifdef PETZ_NATIVE_CONTENT
static void disable_thread_library_calls(void) {
    if (!petz2_content_handle(A32(0))) { hle_set_last_error(6); RET(0, 1); }
    // Every qualified content PE has no static TLS and receives process attach only.
    RET(1, 1);
}

static void load_library(void) {
    const uint32_t native = petz2_load_content(ASTR(0), crt_base);
    if (native) RET(native, 1);
    for (const win32hle_shim *shim = win32hle_module; shim->name; shim++) {
        if (!strcmp(shim->name, "LoadLibraryA")) { shim->fn(); return; }
    }
    hle_fatal("Missing Win32 LoadLibraryA resolver");
}
#endif

#ifdef PETZ4_NATIVE_RUNTIME
static uint32_t exception_filter;

static void register_exception_filter(void) {
    const uint32_t previous = exception_filter;
    exception_filter = A32(0);
    fprintf(stderr, "[Petz 4] Original exception filter registered at %08x\n", exception_filter);
    RET(previous, 1);
}
#endif

#ifdef PETZ_NATIVE_CONTENT
static void dll_on_exit(void) {
    const uint32_t handler = A32(0), begin = A32(1), end = A32(2);
    if (!handler || !begin || !end || !MEM32(begin) || MEM32(end) < MEM32(begin)) RET(0, 0);
    const uint32_t length = MEM32(end) - MEM32(begin);
    if (length % 4 || length > UINT32_MAX - 4) RET(0, 0);
    uint32_t *table = realloc(hle_ptr(MEM32(begin)), length + 4);
    if (!table) RET(0, 0);
    table[length / 4] = handler;
    MEM32(begin) = hle_va(table);
    MEM32(end) = hle_va(table) + length + 4;
    RET(handler, 0);
}

static void exception_prolog(void) {
    const uint32_t saved_ebp = g_ebp, handler = g_eax;
    g_ebp = g_esp;
    g_eax = MEM32(g_esp);
    g_esp -= 12;
    MEM32(g_ebp) = saved_ebp;
    MEM32(g_esp) = MEM32(g_fs_base);
    MEM32(g_esp + 4) = handler;
    MEM32(g_esp + 8) = UINT32_MAX;
    MEM32(g_fs_base) = g_esp;
}
#endif

static void load_library_data(void) {
    if (A32(1) || (A32(2) & ~3u)) { hle_set_last_error(87); RET(0, 3); }
    const uint32_t arguments[] = {A32(0)};
    RET(hle_call_guest(hle_resolve("LoadLibraryA"), 1, arguments), 3);
}

static uint32_t resource_banks[7];
#define BANK_VERSION(number) static void bank_version_##number(void) { RET(MEM32(resource_banks[number] + 0x3010), 0); }
BANK_VERSION(0)
BANK_VERSION(1)
BANK_VERSION(2)
BANK_VERSION(3)
BANK_VERSION(4)
BANK_VERSION(5)
BANK_VERSION(6)
#undef BANK_VERSION

static const struct {
    const char *file;
    const char *symbol;
    uint32_t export_rva;
} version_banks[] = {
    {"Catz " PETZ_EDITION " Rez.dll", "PetzBankVersion0", 0x1010},
    {"Catz " PETZ_EDITION " Snd.dll", "PetzBankVersion1", 0x1010},
    {"Dogz " PETZ_EDITION " Rez.dll", "PetzBankVersion2", 0x1010},
    {"Dogz " PETZ_EDITION " Snd.dll", "PetzBankVersion3", 0x1010},
    {"Petz " PETZ_EDITION " Rez.dll", "PetzBankVersion4", 0x1010},
    {"Petz " PETZ_EDITION " Snd.dll", "PetzBankVersion5", 0x1010},
    {"Intro Retail.dll", "PetzBankVersion6", 0x1006},
};

static void get_proc_address(void) {
    const uint32_t module = A32(0), name = A32(1);
#ifdef PETZ_NATIVE_CONTENT
    const uint32_t native = petz2_content_export(module, name);
    if (native) RET(native, 2);
#endif
    if (module && name >= 0x10000 && !strcmp(hle_ptr(name), "GetDLLVersion")) {
        const uint32_t mark = hle_scratch_mark(), path = hle_scratch(512);
        const uint32_t arguments[] = {module, path, 512};
        const uint32_t length = hle_call_guest(hle_resolve("GetModuleFileNameA"), 3, arguments);
        const char *basename = hle_ptr(path);
        const char *separator = strrchr(basename, '\\');
        if (separator) basename = separator + 1;
        uint32_t result = 0;
        for (unsigned i = 0; length && i < sizeof version_banks / sizeof version_banks[0]; i++) {
            if (strcasecmp(basename, version_banks[i].file)) continue;
            const uint32_t address = module + version_banks[i].export_rva;
            // This stock export only loads its relocated version field and returns.
            if (MEM8(address) != 0xa1 || MEM32(address + 1) != module + 0x3010 || MEM8(address + 5) != 0xc3)
                hle_fatal("Unexpected original GetDLLVersion body in %s", basename);
            resource_banks[i] = module;
            result = hle_resolve(version_banks[i].symbol);
            break;
        }
        hle_scratch_release(mark);
        if (result) RET(result, 2);
    }
    for (const win32hle_shim *shim = win32hle_module; shim->name; shim++) {
        if (!strcmp(shim->name, "GetProcAddress")) { shim->fn(); return; }
    }
    hle_fatal("Missing Win32 GetProcAddress resolver");
}

static const win32hle_shim petz_crt[] = {
#ifdef PETZ34_NATIVE_FILES
    {"_sopen", shared_open}, {"_read", read_descriptor},
    {"_write", write_descriptor}, {"_lseek", seek_descriptor},
    {"_fstat", stat_descriptor}, {"_close", close_descriptor},
#endif
#ifdef PETZ4_NATIVE_RUNTIME
    {"memcpy", petz4_copy_bytes},
    {"strlen", petz4_string_length}, {"strcpy", petz4_copy_string},
    {"_putenv", petz4_put_environment}, {"getenv", petz4_get_environment},
    {"_strupr", petz4_uppercase_string},
#endif
    {"_beginthread", begin_thread},
    {"__set_app_type", set_app_type}, {"__p__fmode", fmode_address}, {"__p__commode", commode_address},
    {"__getmainargs", main_arguments}, {"_initterm", initialize_constructors},
    {"__setusermatherr", math_error_handler}, {"_controlfp", control_fp},
    {"_onexit", add_exit_handler}, {"exit", exit_process}, {"_CxxThrowException", petz2_dispatch_cxx_throw},
    {"calloc", allocate_memory}, {"free", release_memory}, {"sprintf", format_string},
    {"vsprintf", format_argument_list}, {"sscanf", scan_string},
    {"malloc", allocate_uninitialized},
    {"_stricmp", compare_ignore_case}, {"strchr", search_character}, {"strrchr", search_last_character},
    {"strncmp", compare_string_prefix}, {"_strnicmp", compare_ignore_case_prefix}, {"strncpy", copy_string_prefix},
    {"strstr", search_string}, {"strspn", string_accept_span}, {"strcspn", string_reject_span},
    {"_strlwr", lower_string}, {"_strrev", reverse_string}, {"toupper", upper_character}, {"tolower", lower_character},
    {"isspace", is_space_character}, {"isdigit", is_digit_character}, {"isalnum", is_alphanumeric_character},
    {"isxdigit", is_hexadecimal_character},
    {"atoi", parse_decimal_integer}, {"atol", parse_decimal_integer}, {"_itoa", integer_to_string},
    {"strtol", parse_long}, {"strtoul", parse_unsigned_long}, {"strtod", parse_double}, {"_errno", crt_errno},
    {"memmove", move_memory}, {"qsort", sort_guest_array}, {"bsearch", find_guest_element},
    {"srand", seed_random}, {"rand", get_random}, {"time", get_time},
    {"localtime", get_local_time}, {"mktime", make_local_time}, {"difftime", difference_in_time},
    {"strftime", format_local_time},
    {"_ftol", truncate_float}, {"floor", guest_floor}, {"_CIasin", guest_intrinsic_asin},
    {"_CIacos", guest_intrinsic_acos}, {"_CIpow", guest_intrinsic_pow},
    {"__RTDynamicCast", dynamic_cast_guest},
    {"CreateICA", create_information_context}, {"SetMapMode", set_map_mode},
    {"IsIconic", is_iconic}, {"IsZoomed", is_zoomed},
    {"UuidCreate", create_uuid}, {"UuidEqual", equal_uuid},
    {"GetDlgItemInt", get_dialog_integer}, {"SetDlgItemInt", set_dialog_integer},
    {"GetWindowPlacement", get_window_placement}, {"SetWindowPlacement", set_window_placement},
    {"SystemParametersInfoA", system_parameters},
    {"CreateDIBitmap", create_dibitmap},
    {"fopen", open_file}, {"fclose", close_file}, {"fread", read_file}, {"fwrite", write_file},
    {"fseek", seek_file}, {"ftell", tell_file}, {"fgets", read_file_line}, {"fgetc", read_file_character},
    {"FindFirstChangeNotificationA", watch_directory}, {"FindNextChangeNotification", rearm_directory_watch},
    {"FindCloseChangeNotification", close_directory_watch},
#ifdef PETZ_NATIVE_CONTENT
    {"LoadLibraryA", load_library}, {"DisableThreadLibraryCalls", disable_thread_library_calls},
    {"__dllonexit", dll_on_exit},
    {"_EH_prolog", exception_prolog}, {"??2@YAPAXI@Z", allocate_uninitialized}, {"??3@YAXPAX@Z", release_memory},
#endif
#ifdef PETZ4_NATIVE_RUNTIME
    {"SetUnhandledExceptionFilter", register_exception_filter},
#endif
    {"LoadLibraryExA", load_library_data}, {"GetProcAddress", get_proc_address},
    {"PetzBankVersion0", bank_version_0}, {"PetzBankVersion1", bank_version_1},
    {"PetzBankVersion2", bank_version_2}, {"PetzBankVersion3", bank_version_3},
    {"PetzBankVersion4", bank_version_4}, {"PetzBankVersion5", bank_version_5}, {"PetzBankVersion6", bank_version_6},
    {NULL, NULL},
};

int main(void) {
    FILE *game = fopen("/" PETZ_FILENAME, "rb");
    uint8_t header[2] = {0};
    if (!game || fread(header, 1, sizeof header, game) != sizeof header) return 63;
    fclose(game);
    fprintf(stderr, "[%s] Original executable signature %02x %02x\n", PETZ_TITLE, header[0], header[1]);
    if (hle_vm_reserve(crt_base, 0x10000u) != crt_base) return 64;
    MEM32(crt_base + 16) = crt_base + 80;
    MEM32(crt_base + 20) = crt_base + 32;
    MEM32(crt_base + 64) = 0x0009001fu;
    memcpy(hle_ptr(crt_base + 32), PETZ_FILENAME, sizeof PETZ_FILENAME);
    memcpy(hle_ptr(crt_base + 80), "\"" PETZ_FILENAME "\"", sizeof("\"" PETZ_FILENAME "\""));
    eh32_standalone_init();
#ifdef PETZ_NATIVE_AUDIO
    petz2_register_audio();
#endif
    win32hle_register(petz_crt);
    recomp_host_init();
    if (recomp_host_boot_permissive("/" PETZ_FILENAME)) return 65;
    MEM32(PETZ_ADJUST_FDIV_IAT) = crt_base;
    MEM32(PETZ_ACMDLN_IAT) = crt_base + 16;
#ifdef PETZ_NATIVE_CONTENT
    petz2_bind_runtime(crt_base);
#endif
#ifdef PETZ4_NATIVE_RUNTIME
    if (!petz2_load_content("smapi.dll", crt_base)) hle_fatal("Could not load the original Petz 4 voice library");
    if (!petz2_load_content("verbassert.dll", crt_base)) hle_fatal("Could not load the original Petz 4 diagnostics library");
#endif
    enum { desktop_width = 640, desktop_height = 480, desktop_stride = desktop_width * 4 };
    static uint8_t desktop[desktop_height * desktop_stride];
    hle_gdi_window_surface(desktop, desktop_width, desktop_height, desktop_stride, 32);
    if (hle_screen_open(PETZ_TITLE, 0, 0)) return 66;
    fprintf(stderr, "[%s] Calling original startup at %08x\n", PETZ_TITLE, recomp_host_entry());
    return recomp_host_run();
}
