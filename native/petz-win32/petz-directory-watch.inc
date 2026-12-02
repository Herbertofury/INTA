#include <dirent.h>

static struct directory_watch {
    uint32_t event;
    uint64_t signature;
    char path[1024];
} directory_watches[16];

static int directory_signature(const char *path, uint64_t *signature) {
    DIR *directory = opendir(path);
    if (!directory) return 0;
    uint64_t digest = 0;
    for (struct dirent *entry = readdir(directory); entry; entry = readdir(directory)) {
        if (entry->d_type == DT_DIR || !strcmp(entry->d_name, ".") || !strcmp(entry->d_name, "..")) continue;
        const unsigned char *name = (const unsigned char *)entry->d_name;
        uint64_t hash = UINT64_C(14695981039346656037);
        for (; *name; name++) hash = (hash ^ *name) * UINT64_C(1099511628211);
        digest += hash;
    }
    closedir(directory);
    *signature = digest;
    return 1;
}

void __real_hle_path_changed(void);

void __wrap_hle_path_changed(void) {
    __real_hle_path_changed();
    for (size_t i = 0; i < sizeof directory_watches / sizeof *directory_watches; i++) {
        struct directory_watch *watch = &directory_watches[i];
        if (!watch->event) continue;
        uint64_t signature;
        if (!directory_signature(watch->path, &signature) || signature != watch->signature)
            hle_call_guest(hle_resolve("SetEvent"), 1, &watch->event);
    }
}

static void watch_directory(void) {
    if (!ASTR(0) || A32(1) || A32(2) != 1) { /* Direct file-name changes in one VFS directory. */
        hle_set_last_error(87);
        RET(UINT32_MAX, 3);
    }
    for (size_t i = 0; i < sizeof directory_watches / sizeof *directory_watches; i++) {
        struct directory_watch *watch = &directory_watches[i];
        if (watch->event) continue;
        if (!hle_host_path(ASTR(0), watch->path, sizeof watch->path) ||
            !directory_signature(watch->path, &watch->signature)) {
            hle_set_last_error(3);
            RET(UINT32_MAX, 3);
        }
        watch->event = hle_call_guest(hle_resolve("CreateEventA"), 4, (const uint32_t[]){0, 1, 0, 0});
        if (watch->event) RET(watch->event, 3);
        break;
    }
    hle_set_last_error(4);
    RET(UINT32_MAX, 3);
}

static struct directory_watch *directory_watch_lookup(uint32_t event) {
    for (size_t i = 0; event && i < sizeof directory_watches / sizeof *directory_watches; i++)
        if (directory_watches[i].event == event) return &directory_watches[i];
    hle_set_last_error(6);
    return NULL;
}

static void rearm_directory_watch(void) {
    const uint32_t event = A32(0);
    struct directory_watch *watch = directory_watch_lookup(event);
    if (!watch) RET(0, 1);
    if (!directory_signature(watch->path, &watch->signature)) { hle_set_last_error(3); RET(0, 1); }
    RET(hle_call_guest(hle_resolve("ResetEvent"), 1, &event), 1);
}

static void close_directory_watch(void) {
    const uint32_t event = A32(0);
    struct directory_watch *watch = directory_watch_lookup(event);
    if (!watch) RET(0, 1);
    watch->event = 0;
    RET(hle_call_guest(hle_resolve("CloseHandle"), 1, &event), 1);
}
