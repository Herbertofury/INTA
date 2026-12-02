/* Use the Win16 browser host for stock, statically recompiled Dogz. */
#define SEG_51 SEG_24
#define SEG_66 SEG_44
#define inta_catz_load_dll load_dogz_image
#define dos_int21 browser_dos_int21
#define USER_REGISTERCLASS browser_register_class
#define USER_SETCLASSWORD browser_set_class_word
#define USER_LOADBITMAP browser_load_bitmap
#define USER_SHOWWINDOW browser_show_window
#define USER_INVALIDATERECT browser_invalidate_rect
#define USER_GETMESSAGE browser_get_message
#define USER_APPENDMENU browser_append_menu
#define USER_CHECKMENUITEM browser_check_menu_item
#include "../petz-catz/browser-libmain.c"
#include <errno.h>
#include <unistd.h>
#include "dogz-import-fixups.h"
#undef USER_CHECKMENUITEM
#undef USER_APPENDMENU
#undef USER_REGISTERCLASS
#undef USER_SETCLASSWORD
#undef USER_LOADBITMAP
#undef USER_SHOWWINDOW
#undef USER_INVALIDATERECT
#undef USER_GETMESSAGE
#undef dos_int21
#undef inta_catz_load_dll

static void dogz_file_time(CPU *cpu) {
    FILE *file = file_handle(cpu->bx);
    const int set_time = cpu->al != 0;
    cpu->flags |= FLAG_CF;
    cpu->ax = 6;
    if (!file) return;
    const int descriptor = fileno(file);
    struct stat info;
    if (fstat(descriptor, &info)) return;
    struct tm date;
    if (!set_time) {
        if (!localtime_r(&info.st_mtime, &date) || date.tm_year < 80 || date.tm_year > 207) {
            cpu->ax = 1;
            return;
        }
        cpu->cx = (uint16_t)((date.tm_hour << 11) | (date.tm_min << 5) | (date.tm_sec / 2));
        cpu->dx = (uint16_t)(((date.tm_year - 80) << 9) | ((date.tm_mon + 1) << 5) | date.tm_mday);
    } else {
        date = (struct tm){
            .tm_year = (cpu->dx >> 9) + 80,
            .tm_mon = ((cpu->dx >> 5) & 15) - 1,
            .tm_mday = cpu->dx & 31,
            .tm_hour = cpu->cx >> 11,
            .tm_min = (cpu->cx >> 5) & 63,
            .tm_sec = (cpu->cx & 31) * 2,
            .tm_isdst = -1
        };
        const time_t seconds = mktime(&date);
        const struct timespec times[2] = { info.st_atim, { .tv_sec = seconds } };
        if (seconds == (time_t)-1 || fflush(file) || futimens(descriptor, times)) {
            cpu->ax = 5;
            return;
        }
    }
    cpu->ax = 0;
    cpu->flags &= ~FLAG_CF;
}

void dos_int21(CPU *cpu) {
    if (cpu->ah == 0x57 && cpu->al <= 1) {
        dogz_file_time(cpu);
        return;
    }
    if (cpu->ah == 0x0E) {
        /* The isolated DOS file namespace exposes drive C. DOS reports A–C. */
        cpu->al = 3;
        return;
    }
    if (cpu->ah == 0x3B) {
        char directory[192];
        guest_string(cpu, cpu->ds, cpu->dx, directory, sizeof directory);
        if (!strcasecmp(directory, recomp_game.guest_dir) || !strcasecmp(directory, recomp_game.guest_dir + 2)) {
            cpu->ax = 0;
            cpu->flags &= ~FLAG_CF;
            return;
        }
    }
    if (cpu->ah == 0x41) {
        char path[320];
        cpu->flags |= FLAG_CF;
        cpu->ax = 2;
        if (dos_path(cpu, path, sizeof path) && !strncmp(path, "/game/", 6) && strcmp(path, "/game/DOGZ")) {
            if (!unlink(path)) {
                cpu->ax = 0;
                cpu->flags &= ~FLAG_CF;
            } else if (errno != ENOENT) {
                cpu->ax = 5;
            }
        }
        return;
    }
    browser_dos_int21(cpu);
}

void KERNEL_GETDOSENVIRONMENT(CPU *cpu) {
    static uint16_t environment;
    if (!environment) environment = inta_alloc_bitmap(cpu, 16);
    cpu->ax = 0;
    cpu->dx = environment;
    cpu->sp += 4;
}

void KERNEL_GLOBALDOSALLOC(CPU *cpu) {
    const uint32_t bytes = long_argument(cpu, 0);
    const uint16_t allocation = inta_alloc_bitmap(cpu, bytes);
    cpu->ax = cpu->dx = allocation;
    cpu->sp += 8;
}

void KERNEL_GLOBALDOSFREE(CPU *cpu) {
    const uint16_t allocation = argument(cpu, 0);
    cpu->ax = allocation;
    if (inta_allocation_size(allocation)) {
        inta_free_bitmap(cpu, allocation);
        cpu->ax = 0;
    }
    cpu->sp += 6;
}

void win16_int_default(CPU *cpu, int vector) {
    if (vector == 0x31 && cpu->ax == 0x0300 && cpu->bl == 0x21 &&
        mem_read16(cpu, cpu->es, (uint16_t)(cpu->di + 0x1C)) == 0x6900) {
        /* The browser filesystem has no DOS volume serial or media metadata. */
        const uint16_t flags_offset = (uint16_t)(cpu->di + 0x20);
        mem_write16(cpu, cpu->es, (uint16_t)(cpu->di + 0x1C), 1);
        mem_write16(cpu, cpu->es, flags_offset, mem_read16(cpu, cpu->es, flags_offset) | FLAG_CF);
        cpu->flags &= ~FLAG_CF;
        return;
    }
    fprintf(stderr, "Unsupported Dogz interrupt %02X AX=%04X\n", vector, cpu->ax);
    abort();
}

/* Adapted from pcrecomp's Win16 host wsprintf. Varargs are caller-cleaned. */
void USER__WSPRINTF(CPU *cpu) {
    char format[512], output[1024];
    guest_string(cpu, argument(cpu, 6), argument(cpu, 4), format, sizeof format);
    size_t length = 0;
    uint16_t next_arg = 8;
    for (const char *p = format; *p && length < sizeof output - 1; p++) {
        if (*p != '%') {
            output[length++] = *p;
            continue;
        }
        p++;
        if (!*p) break;
        if (*p == '%') {
            output[length++] = '%';
            continue;
        }
        int left = 0, zero = 0, width = 0;
        for (; *p == '-' || *p == '0'; p++) {
            if (*p == '-') left = 1;
            if (*p == '0') zero = 1;
        }
        for (; isdigit((unsigned char)*p); p++) {
            if (width < 1024) width = width * 10 + (*p - '0');
        }
        int precision = -1;
        if (*p == '.') {
            precision = 0;
            for (++p; isdigit((unsigned char)*p); p++)
                if (precision < 1024) precision = precision * 10 + (*p - '0');
        }
        const int long_arg = *p == 'l' || *p == 'L';
        if (long_arg) p++;
        if (!*p) break;
        char item[512] = "";
        if (*p == 's') {
            guest_string(cpu, argument(cpu, next_arg + 2), argument(cpu, next_arg), item, sizeof item);
            next_arg += 4;
            if (precision >= 0 && (size_t)precision < sizeof item) item[precision] = 0;
        } else if (*p == 'c') {
            item[0] = (char)argument(cpu, next_arg);
            next_arg += 2;
        } else if (strchr("diuxX", *p)) {
            uint32_t value = argument(cpu, next_arg);
            next_arg += 2;
            if (long_arg) {
                value |= (uint32_t)argument(cpu, next_arg) << 16;
                next_arg += 2;
            }
            switch (*p) {
                case 'd': case 'i':
                    snprintf(item, sizeof item, "%ld", long_arg ? (long)(int32_t)value : (long)(int16_t)value);
                    break;
                case 'u': snprintf(item, sizeof item, "%lu", (unsigned long)value); break;
                case 'x': snprintf(item, sizeof item, "%lx", (unsigned long)value); break;
                case 'X': snprintf(item, sizeof item, "%lX", (unsigned long)value); break;
            }
        } else {
            item[0] = '%';
            item[1] = *p;
        }
        const int item_length = (int)strlen(item);
        int padding = width - item_length;
        size_t start = 0;
        if (!left && zero && item[0] == '-' && padding > 0 && length < sizeof output - 1) {
            output[length++] = '-';
            start = 1;
        }
        if (!left) while (padding-- > 0 && length < sizeof output - 1) output[length++] = zero ? '0' : ' ';
        for (size_t i = start; item[i] && length < sizeof output - 1; i++) output[length++] = item[i];
        if (left) while (padding-- > 0 && length < sizeof output - 1) output[length++] = ' ';
    }
    output[length] = 0;
    cpu->ax = copy_guest_string(cpu, output, argument(cpu, 2), argument(cpu, 0), sizeof output);
    cpu->sp += 4;
}

EM_JS(int, dogz_report_message_box, (const char *title, const char *body, uint16_t flags), {
    if (typeof Module.onMessageBox === 'function')
        return Module.onMessageBox(UTF8ToString(title), UTF8ToString(body), flags) | 0;
    return 0;
});

void USER_MESSAGEBOX(CPU *cpu) {
    char title[128], body[1024];
    guest_string(cpu, argument(cpu, 4), argument(cpu, 2), title, sizeof title);
    guest_string(cpu, argument(cpu, 8), argument(cpu, 6), body, sizeof body);
    uint16_t choice = dogz_report_message_box(title, body, argument(cpu, 0));
    if (!choice) {
        fprintf(stderr, "Dogz MessageBox: %s: %s\n", title, body);
        if (!strcmp(body, "Program Aborted")) {
            const unsigned begin = g_fn_ring_pos > 512 ? g_fn_ring_pos - 512 : 0;
            for (unsigned i = begin; i < g_fn_ring_pos; i++)
                fprintf(stderr, "%s%s", i == begin ? "" : " ", g_fn_ring[i & (RECOMP_FN_RING_SIZE - 1)]);
            fputc('\n', stderr);
        }
        choice = (argument(cpu, 0) & 0x0F) == 0 ? 1 : 2;
    }
    cpu->ax = choice;
    cpu->sp += 16;
}

void USER_SETRECT(CPU *cpu) {
    const uint16_t off = argument(cpu, 8), seg = argument(cpu, 10);
    cpu->ax = seg != 0;
    if (seg) for (uint16_t i = 0; i < 8; i += 2)
        mem_write16(cpu, seg, (uint16_t)(off + i), argument(cpu, 6 - i));
    cpu->sp += 16;
}

static uint32_t window_extras[128], window_extended_styles[128];
static uint32_t control_procedures[UINT16_MAX + 1];

void USER_CREATEWINDOWEX(CPU *cpu) {
    const uint32_t extended_style = long_argument(cpu, 30);
    USER_CREATEWINDOW(cpu);
    if (cpu->ax) window_extended_styles[cpu->ax - 1] = extended_style;
    cpu->sp += 4;
}

static uint32_t window_long(uint16_t handle, int16_t index, const uint32_t *replacement) {
    if (control_for_handle(handle)) {
        if (index != -4) return 0;
        const uint32_t previous = control_procedures[handle];
        if (replacement) control_procedures[handle] = *replacement;
        return previous;
    }
    if (!handle || handle > window_count || !windows[handle - 1].window_class) return 0;
    Window *window = &windows[handle - 1];
    uint32_t *value = index == 0 ? &window_extras[handle - 1] : index == -16 ? &window->style :
                      index == -20 ? &window_extended_styles[handle - 1] : NULL;
    if (value) {
        const uint32_t previous = *value;
        if (replacement) *value = *replacement;
        return previous;
    }
    if (index == -4) {
        const uint32_t previous = ((uint32_t)window->window_class->segment << 16) | window->window_class->offset;
        if (replacement) {
            window->dialog_class = *window->window_class;
            window->dialog_class.segment = (uint16_t)(*replacement >> 16);
            window->dialog_class.offset = (uint16_t)*replacement;
            window->window_class = &window->dialog_class;
        }
        return previous;
    }
    return 0;
}

void USER_GETWINDOWLONG(CPU *cpu) {
    const uint32_t value = window_long(argument(cpu, 2), (int16_t)argument(cpu, 0), NULL);
    cpu->ax = (uint16_t)value;
    cpu->dx = (uint16_t)(value >> 16);
    cpu->sp += 8;
}

void USER_SETWINDOWLONG(CPU *cpu) {
    const uint32_t value = long_argument(cpu, 0);
    const uint32_t previous = window_long(argument(cpu, 6), (int16_t)argument(cpu, 4), &value);
    cpu->ax = (uint16_t)previous;
    cpu->dx = (uint16_t)(previous >> 16);
    cpu->sp += 12;
}

EM_JS(void, dogz_control_enabled, (uint16_t dialog, uint16_t id, int enabled), {
    Module.onControlEnabled?.(dialog, id, Boolean(enabled));
});

void USER_ENABLEWINDOW(CPU *cpu) {
    const uint16_t handle = argument(cpu, 2);
    const int enabled = argument(cpu, 0) != 0;
    DialogControl *control = control_for_handle(handle);
    cpu->ax = 0;
    if (control) {
        cpu->ax = (control->style & 0x08000000u) != 0;
        if (enabled) control->style &= ~0x08000000u;
        else control->style |= 0x08000000u;
        dogz_control_enabled(1 + ((handle - 0x8000) >> 8), control->id, enabled);
    } else if (handle && handle <= window_count && windows[handle - 1].window_class) {
        Window *window = &windows[handle - 1];
        const int was_disabled = (window->style & 0x08000000u) != 0;
        if (enabled) window->style &= ~0x08000000u;
        else window->style |= 0x08000000u;
        if (enabled == was_disabled) call_window(cpu, handle, 0x000A, enabled, 0);
        cpu->ax = was_disabled;
    }
    cpu->sp += 8;
}

void USER_ISWINDOWVISIBLE(CPU *cpu) {
    const uint16_t handle = argument(cpu, 0);
    const DialogControl *control = control_for_handle(handle);
    cpu->ax = control ? (control->style & 0x10000000u) != 0 :
        handle && handle <= window_count && windows[handle - 1].visible;
    cpu->sp += 6;
}

void USER_ISICONIC(CPU *cpu) {
    const uint16_t handle = argument(cpu, 0);
    cpu->ax = handle && handle <= window_count && (windows[handle - 1].style & 0x20000000u) != 0;
    cpu->sp += 6;
}

void USER_GETPARENT(CPU *cpu) {
    const uint16_t handle = argument(cpu, 0);
    cpu->ax = 0;
    if (control_for_handle(handle)) cpu->ax = 1 + ((handle - 0x8000) >> 8);
    else if (handle && handle <= window_count) cpu->ax = windows[handle - 1].parent;
    cpu->sp += 6;
}

static uint8_t dogz_controls_dirty[128];

void USER_SHOWWINDOW(CPU *cpu) {
    const int visible = argument(cpu, 0) != 0;
    const uint16_t handle = argument(cpu, 2);
    DialogControl *control = control_for_handle(handle);
    if (control) {
        cpu->ax = (control->style & 0x10000000u) != 0;
        if (visible) control->style |= 0x10000000u;
        else control->style &= ~0x10000000u;
        dogz_controls_dirty[(handle - 0x8000) >> 8] = 1;
        cpu->sp += 8;
        return;
    }
    browser_show_window(cpu);
    if (handle && handle <= window_count && windows[handle - 1].window_class && cpu->ax != visible) {
        Window *window = &windows[handle - 1];
        if (visible) window->dirty = 1;
        dogz_controls_dirty[handle - 1] = visible;
        call_window(cpu, handle, 0x0018, visible, 0);
    }
}

void USER_INVALIDATERECT(CPU *cpu) {
    const uint16_t handle = argument(cpu, 6);
    if (control_for_handle(handle)) {
        dogz_controls_dirty[(handle - 0x8000) >> 8] = 1;
        cpu->ax = 1;
        cpu->sp += 12;
        return;
    }
    if (handle && handle <= window_count && windows[handle - 1].control_count)
        dogz_controls_dirty[handle - 1] = 1;
    browser_invalidate_rect(cpu);
}

static int owner_draw_button(const DialogControl *control) {
    return !strcmp(control->class_name, "Button") && (control->style & 15) == 11 &&
        (control->style & 0x10000000u);
}

static void draw_dogz_controls(CPU *cpu) {
    for (uint16_t i = 0; i < window_count; i++) {
        Window *window = &windows[i];
        if (!window->visible || !dogz_controls_dirty[i]) continue;
        dogz_controls_dirty[i] = 0;
        for (uint16_t j = 0; j < window->control_count; j++) {
            const DialogControl *control = &window->controls[j];
            if (!owner_draw_button(control)) continue;
            const uint16_t context = allocate_context();
            if (!context) break;
            const uint16_t handle = control_handle(i + 1, control);
            context_windows[context - CONTEXT_BASE] = i + 1;
            viewport_origins[context - CONTEXT_BASE][0] = 2 * control->x;
            viewport_origins[context - CONTEXT_BASE][1] = 2 * control->y;
            const uint16_t stack = cpu->sp;
            cpu->sp -= 26;
            const uint16_t fields[] = {
                4, control->id, 0, 1, (control->style & 0x08000000u) ? 4 : 0, handle, context,
                0, 0, (uint16_t)(2 * control->width), (uint16_t)(2 * control->height), 0, 0
            };
            for (uint16_t k = 0; k < sizeof fields / sizeof fields[0]; k++)
                mem_write16(cpu, cpu->ss, (uint16_t)(cpu->sp + 2 * k), fields[k]);
            call_window(cpu, i + 1, 0x002B, control->id, ((uint32_t)cpu->ss << 16) | cpu->sp);
            cpu->sp = stack;
            display_contexts[context - CONTEXT_BASE] = 0;
        }
    }
}

void USER_GETMESSAGE(CPU *cpu) {
    draw_dogz_controls(cpu);
    browser_get_message(cpu);
}

void USER_GETWINDOWPLACEMENT(CPU *cpu) {
    const uint16_t handle = argument(cpu, 4), seg = argument(cpu, 2), off = argument(cpu, 0);
    cpu->ax = 0;
    if (handle && handle <= window_count && windows[handle - 1].window_class &&
        seg && mem_read16(cpu, seg, off) == 22) {
        const Window *window = &windows[handle - 1];
        mem_write16(cpu, seg, off + 2, 0);
        mem_write16(cpu, seg, off + 4, window->visible ? (window->style & 0x20000000u ? 2 : 1) : 0);
        for (uint16_t i = 6; i <= 12; i += 2) mem_write16(cpu, seg, off + i, UINT16_MAX);
        mem_write16(cpu, seg, off + 14, window->x);
        mem_write16(cpu, seg, off + 16, window->y);
        mem_write16(cpu, seg, off + 18, window->x + window->width);
        mem_write16(cpu, seg, off + 20, window->y + window->height);
        cpu->ax = 1;
    }
    cpu->sp += 10;
}

void USER_ENUMTASKWINDOWS(CPU *cpu) {
    /* All top-level game windows belong to this isolated Win16 task. */
    if (argument(cpu, 8) == 0x00FF && argument(cpu, 6)) {
        USER_ENUMWINDOWS(cpu);
        cpu->sp += 2;
        return;
    }
    cpu->ax = 0;
    cpu->sp += 14;
}

typedef struct {
    uint16_t handle, count, selection;
    char items[64][128];
} DogzListBox;
static DogzListBox dogz_list_boxes[16];

static DogzListBox *dogz_list_box(uint16_t handle) {
    for (unsigned i = 0; i < sizeof dogz_list_boxes / sizeof dogz_list_boxes[0]; i++) {
        DogzListBox *list = &dogz_list_boxes[i];
        if (list->handle == handle) return list;
        if (list->handle && control_for_handle(list->handle)) continue;
        list->handle = handle;
        list->count = 0;
        list->selection = UINT16_MAX;
        return list;
    }
    return NULL;
}

static uint16_t list_box_message(CPU *cpu, DogzListBox *list, uint16_t message, uint16_t value, uint32_t parameter) {
    if (!list) return UINT16_MAX;
    const uint16_t segment = (uint16_t)(parameter >> 16), offset = (uint16_t)parameter;
    switch (message) {
        case 0x0401:
            if (!segment || list->count == sizeof list->items / sizeof list->items[0]) return UINT16_MAX;
            guest_string(cpu, segment, offset, list->items[list->count], sizeof list->items[0]);
            return list->count++;
        case 0x0405:
            list->count = 0;
            list->selection = UINT16_MAX;
            return 0;
        case 0x0407:
            list->selection = value < list->count ? value : UINT16_MAX;
            return list->selection;
        case 0x0409: return list->selection;
        case 0x040A:
            return value < list->count && segment ?
                copy_guest_string(cpu, list->items[value], segment, offset, sizeof list->items[0]) : UINT16_MAX;
        case 0x040B: return value < list->count ? (uint16_t)strlen(list->items[value]) : UINT16_MAX;
        case 0x040C: return list->count;
        default: return 0;
    }
}

static uint16_t dogz_control_fonts[UINT16_MAX + 1];

void USER_SENDDLGITEMMESSAGE(CPU *cpu) {
    const uint16_t dialog = argument(cpu, 10), id = argument(cpu, 8);
    const uint16_t message = argument(cpu, 6), value = argument(cpu, 4);
    const uint32_t parameter = long_argument(cpu, 0);
    DialogControl *control = control_for(dialog, id);
    cpu->ax = cpu->dx = 0;
    cpu->sp += 16;
    if (!control) return;
    const uint16_t handle = control_handle(dialog, control);
    if (message == 0x0030) {
        dogz_control_fonts[handle] = value;
    } else if (message == 0x0031) {
        cpu->ax = dogz_control_fonts[handle];
    } else if (!strcasecmp(control->class_name, "ListBox") && message >= 0x0401 && message <= 0x0425) {
        cpu->ax = list_box_message(cpu, dogz_list_box(handle), message, value, parameter);
        cpu->dx = cpu->ax == UINT16_MAX ? UINT16_MAX : 0;
    } else if (!strcasecmp(control->class_name, "Button") && (message == 0x0400 || message == 0x0401)) {
        if (message == 0x0401) {
            control->checked = value;
            update_control(dialog, control);
        } else cpu->ax = control->checked;
    } else {
        push16(cpu, handle);
        push16(cpu, message);
        push16(cpu, value);
        push32(cpu, parameter);
        push32(cpu, 0);
        USER_SENDMESSAGE(cpu);
    }
}

void USER_ISDIALOGMESSAGE(CPU *cpu) {
    const uint16_t dialog = argument(cpu, 4), segment = argument(cpu, 2), offset = argument(cpu, 0);
    cpu->ax = 0;
    cpu->sp += 10;
    if (!segment || !dialog || dialog > window_count || !windows[dialog - 1].controls ||
        mem_read16(cpu, segment, offset + 2) != 0x0100) return;
    const uint16_t target = mem_read16(cpu, segment, offset);
    if (target != dialog && (!control_for_handle(target) || 1 + ((target - 0x8000) >> 8) != dialog)) return;
    const uint16_t key = mem_read16(cpu, segment, offset + 4);
    if (key == 0x1B || key == 0x0D) {
        const uint16_t id = key == 0x1B ? 2 : 1;
        const DialogControl *control = control_for(dialog, id);
        if (!control || !(control->style & 0x08000000u)) {
            call_window(cpu, dialog, 0x0111, id, control ? control_handle(dialog, control) : 0);
            cpu->ax = 1;
        }
    }
}

enum { DOGZ_MENU_BASE = 0x2100 };
typedef struct {
    MenuItem items[48];
    uint16_t length;
    int allocated;
} DogzMenu;
static DogzMenu dogz_menus[48];
static struct {
    uint16_t id, style;
    char name[64];
} class_menu[128];

static int class_index(const WindowClass *window_class) {
    for (uint16_t i = 0; i < class_count; i++) if (window_class == &window_classes[i]) return i;
    return -1;
}

static DogzMenu *dogz_menu(uint16_t handle) {
    const unsigned index = (unsigned)handle - DOGZ_MENU_BASE;
    if (index >= sizeof dogz_menus / sizeof dogz_menus[0] || !dogz_menus[index].allocated) return NULL;
    return &dogz_menus[index];
}

static uint16_t new_menu(void) {
    for (uint16_t i = 0; i < sizeof dogz_menus / sizeof dogz_menus[0]; i++) {
        if (dogz_menus[i].allocated) continue;
        dogz_menus[i].allocated = 1;
        dogz_menus[i].length = 0;
        return DOGZ_MENU_BASE + i;
    }
    return 0;
}

static uint16_t menu_word(const uint8_t *bytes) {
    return (uint16_t)(bytes[0] | bytes[1] << 8);
}

static uint16_t read_menu(const uint8_t **cursor, const uint8_t *end, unsigned depth) {
    if (depth > 8) return 0;
    const uint16_t handle = new_menu();
    DogzMenu *menu = dogz_menu(handle);
    if (!menu) return 0;
    while ((size_t)(end - *cursor) >= 2 && menu->length < sizeof menu->items / sizeof menu->items[0]) {
        const uint16_t flags = menu_word(*cursor);
        *cursor += 2;
        MenuItem item = {.flags = flags & ~0x0080u};
        if (!(flags & 0x0010)) {
            if (end - *cursor < 2) break;
            item.id = menu_word(*cursor);
            *cursor += 2;
        }
        const uint8_t *label_end = memchr(*cursor, 0, (size_t)(end - *cursor));
        if (!label_end) break;
        const size_t length = (size_t)(label_end - *cursor);
        memcpy(item.label, *cursor, length < sizeof item.label ? length : sizeof item.label - 1);
        *cursor = label_end + 1;
        if (flags & 0x0010) item.id = read_menu(cursor, end, depth + 1);
        menu->items[menu->length++] = item;
        if (flags & 0x0080) return handle;
    }
    return handle;
}

static uint16_t resource_menu(uint16_t instance, const char *name, uint16_t id) {
    if ((!name || !*name) && !id) return 0;
    uint32_t length = 0;
    const uint16_t resource = ne_find_resource(instance, 4, NULL, id, name && *name ? name : NULL);
    const uint8_t *bytes = resource ? ne_resource_bytes(resource, &length) : NULL;
    if (!bytes || length < 4 || menu_word(bytes) != 0) return 0;
    const uint32_t offset = 4u + menu_word(bytes + 2);
    if (offset >= length) return 0;
    const uint8_t *cursor = bytes + offset;
    return read_menu(&cursor, bytes + length, 0);
}

void USER_REGISTERCLASS(CPU *cpu) {
    const uint16_t off = argument(cpu, 0), seg = argument(cpu, 2), previous = class_count;
    browser_register_class(cpu);
    if (class_count == previous) return;
    const uint16_t menu_off = mem_read16(cpu, seg, off + 18), menu_seg = mem_read16(cpu, seg, off + 20);
    class_menu[previous].style = mem_read16(cpu, seg, off);
    class_menu[previous].id = menu_seg ? 0 : menu_off;
    if (menu_seg) guest_string(cpu, menu_seg, menu_off, class_menu[previous].name, sizeof class_menu[previous].name);
}

void USER_GETCLASSWORD(CPU *cpu) {
    const uint16_t handle = argument(cpu, 2);
    const int16_t index = (int16_t)argument(cpu, 0);
    cpu->ax = 0;
    if (handle && handle <= window_count) {
        const WindowClass *window_class = windows[handle - 1].window_class;
        if (window_class) {
            const int position = class_index(window_class);
            if (index == -26 && position >= 0) cpu->ax = class_menu[position].style;
            else if (index == -14) cpu->ax = window_class->icon;
            else if (index == -12) cpu->ax = window_class->cursor;
        }
    }
    cpu->sp += 8;
}

void USER_SETCLASSWORD(CPU *cpu) {
    if ((int16_t)argument(cpu, 2) != -26) { browser_set_class_word(cpu); return; }
    const uint16_t handle = argument(cpu, 4);
    cpu->ax = 0;
    if (handle && handle <= window_count) {
        const int position = class_index(windows[handle - 1].window_class);
        if (position >= 0) {
            cpu->ax = class_menu[position].style;
            class_menu[position].style = argument(cpu, 0);
        }
    }
    cpu->sp += 10;
}

void USER_GETMENU(CPU *cpu) {
    const uint16_t handle = argument(cpu, 0);
    cpu->ax = 0;
    if (handle && handle <= window_count) {
        Window *window = &windows[handle - 1];
        if (!window->menu && window->window_class) {
            const int index = class_index(window->window_class);
            if (index >= 0) window->menu = resource_menu(window->instance, class_menu[index].name, class_menu[index].id);
        }
        cpu->ax = window->menu;
    }
    cpu->sp += 6;
}

void USER_GETSUBMENU(CPU *cpu) {
    DogzMenu *menu = dogz_menu(argument(cpu, 2));
    const uint16_t position = argument(cpu, 0);
    cpu->ax = menu && position < menu->length && (menu->items[position].flags & 0x0010) ?
        menu->items[position].id : 0;
    cpu->sp += 8;
}

void USER_CREATEPOPUPMENU(CPU *cpu) {
    cpu->ax = new_menu();
    cpu->sp += 4;
}

static void insert_menu_item(CPU *cpu, DogzMenu *menu, uint16_t position) {
    cpu->ax = 0;
    if (!menu || position > menu->length || menu->length == sizeof menu->items / sizeof menu->items[0]) return;
    MenuItem item = {.id = argument(cpu, 4), .flags = argument(cpu, 6)};
    if (!(item.flags & (0x0004 | 0x0100 | 0x0800)) && argument(cpu, 2))
        guest_string(cpu, argument(cpu, 2), argument(cpu, 0), item.label, sizeof item.label);
    memmove(&menu->items[position + 1], &menu->items[position], (menu->length - position) * sizeof menu->items[0]);
    menu->items[position] = item;
    menu->length++;
    cpu->ax = 1;
}

void USER_APPENDMENU(CPU *cpu) {
    const uint16_t handle = argument(cpu, 8);
    DogzMenu *menu = dogz_menu(handle);
    if (!menu) { browser_append_menu(cpu); return; }
    insert_menu_item(cpu, menu, menu->length);
    cpu->sp += 14;
}

static uint16_t menu_position(const DogzMenu *menu, uint16_t id, uint16_t flags) {
    if (flags & 0x0400) return id;
    for (uint16_t i = 0; i < menu->length; i++) if (menu->items[i].id == id) return i;
    return UINT16_MAX;
}

void USER_INSERTMENU(CPU *cpu) {
    DogzMenu *menu = dogz_menu(argument(cpu, 10));
    const uint16_t position = menu ? menu_position(menu, argument(cpu, 8), argument(cpu, 6)) : UINT16_MAX;
    insert_menu_item(cpu, menu, position);
    cpu->sp += 16;
}

static void set_menu_flags(CPU *cpu, DogzMenu *menu, uint16_t mask) {
    cpu->ax = UINT16_MAX;
    if (!menu) return;
    const uint16_t flags = argument(cpu, 0), position = menu_position(menu, argument(cpu, 2), flags);
    if (position >= menu->length) return;
    MenuItem *item = &menu->items[position];
    cpu->ax = item->flags & mask;
    item->flags = (item->flags & ~mask) | (flags & mask);
}

void USER_CHECKMENUITEM(CPU *cpu) {
    DogzMenu *menu = dogz_menu(argument(cpu, 4));
    if (!menu) { browser_check_menu_item(cpu); return; }
    set_menu_flags(cpu, menu, 0x0008);
    cpu->sp += 10;
}

void USER_ENABLEMENUITEM(CPU *cpu) {
    set_menu_flags(cpu, dogz_menu(argument(cpu, 4)), 0x0003);
    cpu->sp += 10;
}

void USER_DESTROYMENU(CPU *cpu) {
    DogzMenu *menu = dogz_menu(argument(cpu, 0));
    cpu->ax = menu != NULL;
    if (menu) menu->allocated = 0;
    cpu->sp += 6;
}

void GDI_CREATEBRUSHINDIRECT(CPU *cpu) {
    const uint16_t off = argument(cpu, 0), seg = argument(cpu, 2);
    const uint16_t style = mem_read16(cpu, seg, off);
    if (style == 0) {
        const uint32_t color = mem_read32(cpu, seg, (uint16_t)(off + 2));
        mem_write32(cpu, cpu->ss, (uint16_t)(cpu->sp + 4), color);
        GDI_CREATESOLIDBRUSH(cpu);
        return;
    }
    cpu->ax = style == 1 ? 0x0F05 : 0;
    cpu->sp += 8;
}

void USER_LOADBITMAP(CPU *cpu) {
    const uint16_t instance = argument(cpu, 4), seg = argument(cpu, 2), id = argument(cpu, 0);
    browser_load_bitmap(cpu);
    if (cpu->ax) return;
    char name[128] = "";
    if (seg) guest_string(cpu, seg, id, name, sizeof name);
    const uint16_t resource = ne_find_resource(instance, 2, NULL, seg ? -1 : id, name);
    uint32_t length = 0;
    const uint8_t *bytes = resource ? ne_resource_bytes(resource, &length) : NULL;
    if (!bytes || length < 40 || word(bytes + 14) != 24 || dword(bytes + 16) || !prepare_colors()) return;
    const uint32_t header_size = dword(bytes);
    const int32_t width = (int32_t)dword(bytes + 4), signed_height = (int32_t)dword(bytes + 8);
    if (header_size < 40 || header_size > length || width < 1 || width > 2048 ||
        signed_height < -2048 || signed_height > 2048 || !signed_height) return;
    const uint16_t height = signed_height < 0 ? -signed_height : signed_height;
    const uint16_t source_stride = ((uint16_t)width * 3 + 3) & ~3;
    const uint16_t stride = ((uint16_t)width + 3) & ~3;
    if ((uint32_t)source_stride * height > length - header_size) return;
    for (uint16_t i = 0; i < 128; i++) {
        IndexedBitmap *bitmap = &bitmaps[i];
        if (bitmap->selector) continue;
        const uint16_t selector = inta_alloc_bitmap(cpu, (uint32_t)stride * height);
        if (!selector) return;
        *bitmap = (IndexedBitmap){
            .selector = selector, .width = (uint16_t)width, .height = height,
            .stride = stride, .top_down = signed_height < 0
        };
        memcpy(bitmap->colors, active_colors, sizeof bitmap->colors);
        for (uint16_t row = 0; row < height; row++) {
            uint8_t *pixels = cpu->mem + cpu->sel_base[selector] + (size_t)row * stride;
            const uint8_t *source = bytes + header_size + (size_t)row * source_stride;
            for (uint16_t x = 0; x < width; x++) {
                const uint8_t color[3] = {source[x * 3 + 2], source[x * 3 + 1], source[x * 3]};
                pixels[x] = nearest_color(bitmap, color);
            }
        }
        cpu->ax = BITMAP_BASE + i;
        fprintf(stderr, "Loaded original Dogz 24-bit bitmap %u: %ldx%u\n", id, (long)width, height);
        return;
    }
}

void GDI_CREATEDIBITMAP(CPU *cpu) {
    const uint16_t header_off = argument(cpu, 14), header_seg = argument(cpu, 16);
    const uint16_t info_off = argument(cpu, 2), info_seg = argument(cpu, 4);
    const uint16_t bits_off = argument(cpu, 6), bits_seg = argument(cpu, 8);
    const uint16_t usage = argument(cpu, 0);
    const int initialize = long_argument(cpu, 10) & 4;
    const uint32_t header_size = mem_read32(cpu, header_seg, header_off);
    const int32_t width = (int32_t)mem_read32(cpu, header_seg, header_off + 4);
    const int32_t signed_height = (int32_t)mem_read32(cpu, header_seg, header_off + 8);
    const uint16_t depth = mem_read16(cpu, header_seg, header_off + 14);
    const uint32_t compression = mem_read32(cpu, header_seg, header_off + 16);
    cpu->ax = 0;
    cpu->sp += 24;
    if (!header_seg || header_size != 40 || width < 1 || width > 2048 || !signed_height ||
        signed_height < -2048 || signed_height > 2048 || compression || usage > 1 ||
        (depth != 1 && depth != 4 && depth != 8)) return;

    const uint16_t height = signed_height > 0 ? signed_height : -signed_height;
    const uint16_t stride = ((uint16_t)width + 3) & ~3;
    const uint16_t source_stride = (uint16_t)(((width * depth + 31) / 32) * 4);
    const uint32_t source = seg_off(cpu, bits_seg, bits_off);
    if (initialize && (!bits_seg || source > cpu->mem_size ||
        (uint32_t)source_stride * height > cpu->mem_size - source)) return;
    for (uint16_t index = 0; index < 128; index++) {
        IndexedBitmap *bitmap = &bitmaps[index];
        if (bitmap->selector) continue;
        const uint16_t selector = inta_alloc_bitmap(cpu, (uint32_t)stride * height);
        if (!selector) return;
        *bitmap = (IndexedBitmap){
            .selector = selector, .width = (uint16_t)width, .height = height,
            .stride = stride, .top_down = signed_height < 0
        };
        if (prepare_colors()) memcpy(bitmap->colors, active_colors, sizeof bitmap->colors);
        const uint32_t explicit_colors = mem_read32(cpu, header_seg, header_off + 32);
        const uint16_t color_count = explicit_colors && explicit_colors <= (1u << depth) ? explicit_colors : 1u << depth;
        for (uint16_t i = 0; info_seg && i < color_count; i++) {
            if (usage == 0) {
                const uint16_t offset = (uint16_t)(info_off + header_size + i * 4);
                for (uint16_t c = 0; c < 3; c++)
                    bitmap->colors[i][c] = mem_read8(cpu, info_seg, (uint16_t)(offset + 2 - c));
            } else {
                const uint16_t color = mem_read16(cpu, info_seg, (uint16_t)(info_off + header_size + i * 2));
                if (color < 256) memcpy(bitmap->colors[i], active_colors[color], sizeof bitmap->colors[i]);
            }
        }
        if (initialize) {
            uint8_t *destination = cpu->mem + cpu->sel_base[selector];
            for (uint16_t row = 0; row < height; row++) {
                const uint8_t *line = cpu->mem + source + (size_t)row * source_stride;
                uint8_t *pixels = destination + (size_t)row * stride;
                if (depth == 8) memcpy(pixels, line, (size_t)width);
                else for (uint16_t x = 0; x < width; x++) {
                    const uint16_t bit = x * depth;
                    pixels[x] = (line[bit / 8] >> (8 - depth - bit % 8)) & ((1u << depth) - 1);
                }
            }
        }
        cpu->ax = BITMAP_BASE + index;
        fprintf(stderr, "Dogz DIB: %ld×%u, %u-bit\n", (long)width, height, depth);
        return;
    }
}

EM_JS(void, describe_window, (uint16_t handle, const char *title, const char *class_name, uint16_t parent,
        int16_t x, int16_t y, int16_t width, int16_t height, int visible), {
    Module.onDogzWindow?.(handle, UTF8ToString(title), UTF8ToString(class_name), parent,
                         x, y, width, height, Boolean(visible));
});

EM_JS(void, describe_control, (uint16_t handle, uint16_t id, const char *class_name, const char *text,
        uint32_t style, int16_t x, int16_t y, int16_t width, int16_t height), {
    Module.onDogzControl?.(handle, id, UTF8ToString(class_name), UTF8ToString(text), style, x, y, width, height);
});

void inta_dogz_describe_windows(void) {
    for (uint16_t i = 0; i < window_count; i++) {
        const Window *window = &windows[i];
        if (!window->window_class) continue;
        describe_window(i + 1, window->title, window->window_class->name, window->parent,
                        window->x, window->y, window->width, window->height, window->visible);
        for (uint16_t j = 0; j < window->control_count; j++) {
            const DialogControl *control = &window->controls[j];
            describe_control(i + 1, control->id, control->class_name, control->text, control->style,
                             control->x, control->y, control->width, control->height);
        }
    }
}

int inta_dogz_input(uint16_t target, uint16_t message, uint16_t keys, uint32_t point) {
    if (!loaded || !target || target > window_count || !windows[target - 1].window_class) return 0;
    if (message >= 0x0200 && message <= 0x0205) {
        pointer_x = (int16_t)point;
        pointer_y = (int16_t)(point >> 16);
        inta_catz_set_key(1, keys & 1);
        inta_catz_set_key(2, keys & 2);
        if (capture_window) target = capture_window;
        Window *window = &windows[target - 1];
        if (message == 0x0202 && window->controls) {
            for (uint16_t i = window->control_count; i > 0; i--) {
                const DialogControl *control = &window->controls[i - 1];
                if (!owner_draw_button(control) || (control->style & 0x08000000u)) continue;
                if (pointer_x < 2 * control->x || pointer_x >= 2 * (control->x + control->width) ||
                    pointer_y < 2 * control->y || pointer_y >= 2 * (control->y + control->height)) continue;
                return enqueue_message(target, 0x0111, control->id, control_handle(target, control));
            }
        }
    } else if (message != 0x001C && message != 0x0100 && message != 0x0101 && message != 0x0102) {
        return 0;
    }
    return enqueue_message(target, message, keys, point);
}

int inta_catz_load_dll(uint8_t *image, uint32_t size) {
    if (!image || size != RECOMP_IMAGE_SIZE || loaded) return -1;
    for (size_t i = 0; i < sizeof dogz_imports / sizeof dogz_imports[0]; i++) {
        uint8_t *site = image + SEG_SEGMENT_BASE[dogz_imports[i].source] + dogz_imports[i].offset;
        if (dogz_imports[i].type != 2) {
            site[0] = (uint8_t)dogz_imports[i].entry;
            site[1] = (uint8_t)(dogz_imports[i].entry >> 8);
            site += 2;
        }
        if (dogz_imports[i].type != 5) {
            site[0] = (uint8_t)dogz_imports[i].target;
            site[1] = (uint8_t)(dogz_imports[i].target >> 8);
        }
    }
    if (load_dogz_image(image, size) != 1) return 0;
    CPU *cpu = &engine_cpu;
    for (unsigned i = 1; i + 1 < RECOMP_NUM_MODULES; i++) {
        const RecompModule *module = &RECOMP_MODULES[i];
        if (!module->cs) continue;
        cpu->ds = cpu->es = cpu->di = module->dgroup;
        cpu->sp = RECOMP_STACK_SP ? RECOMP_STACK_SP : 0xFFFE;
        cpu->cs = module->cs;
        cpu->cx = module->heap;
        dispatch_far(cpu, module->cs, module->ip);
        if (cpu->ax != 1) {
            fprintf(stderr, "Dogz module %s could not initialize (%u)\n", module->name, cpu->ax);
            loaded = 0;
            cpu_free(cpu);
            return 0;
        }
    }
    return 1;
}

const RecompGame recomp_game = {
    .title = "Dogz",
    .guest_dir = "C:\\DOGZ",
    .ini_fallbacks = {"LASTDOG.INI", "PUPPYZ.INI", NULL},
    .path_anchor = "data",
    .ini_defaults = {"playpenBitmap", "PLAIN.BMP", NULL},
    .palette_type = 0x7F01,
    .palette_id = 10256,
    .resource_tags = 1,
    .resource_fallback = 1
};
