#include <fcntl.h>
#include <stdlib.h>
#include <sys/stat.h>
#include <unistd.h>

enum { petz4_fd_block = 32, petz4_fd_blocks = 64 };
struct petz4_fd_record {
    uint32_t handle;
    uint8_t flags;
    uint8_t reserved[31];
};
_Static_assert(sizeof(struct petz4_fd_record) == 36, "Petz 4 uses VC6's x86 descriptor stride");
static struct petz4_fd_record petz4_fds[petz4_fd_blocks][petz4_fd_block];
static uint32_t petz4_fd_table[petz4_fd_blocks];
static struct petz4_fd_record petz4_invalid_fd = { .handle = UINT32_MAX };

uint32_t petz4_crt_data(const char *name) {
    if (!strcmp(name, "__badioinfo")) return hle_va(&petz4_invalid_fd);
    if (strcmp(name, "__pioinfo")) return 0;
    for (unsigned i = 0; i < petz4_fd_blocks; i++) petz4_fd_table[i] = hle_va(petz4_fds[i]);
    return hle_va(petz4_fd_table);
}

static struct petz4_fd_record *petz4_descriptor(uint32_t fd) {
    return fd < petz4_fd_block * petz4_fd_blocks ? &petz4_fds[fd / petz4_fd_block][fd % petz4_fd_block] : NULL;
}

static void petz4_shared_open(void) {
    const uint32_t flags = A32(1), share = A32(2);
    const char *name = guest_string(A32(0), SIZE_MAX);
    char path[1024];
    const unsigned access = flags & 3u;
    if (access == 3 || share != 0x40u || !(flags & 0x8000u) || (flags & 0x4000u)) {
        hle_fatal("Original Petz 4 requested unsupported _sopen flags %04x, share %02x", flags, share);
    }
    int mode = access == 0 ? O_RDONLY : access == 1 ? O_WRONLY : O_RDWR;
    if (flags & 0x008u) mode |= O_APPEND;
    if (flags & 0x100u) mode |= O_CREAT;
    if (flags & 0x200u) mode |= O_TRUNC;
    if (flags & 0x400u) mode |= O_EXCL;
    const int found = (mode & O_CREAT) ? hle_host_path_for_write(name, path, sizeof path, !(mode & O_TRUNC))
                                      : hle_host_path(name, path, sizeof path);
    // The write resolver also returns the destination for a new file.
    const int allow_open = found || ((mode & O_CREAT) && path[0]);
    if (!allow_open) errno = ENOENT;
    const mode_t permissions = A32(3) & 0x80u ? 0666 : 0444;
    const int fd = allow_open ? open(path, mode, permissions) : -1;
    if (fd >= 0) {
        struct petz4_fd_record *record = petz4_descriptor(fd);
        if (!record) { close(fd); errno = EMFILE; RET(-1, 0); }
        record->handle = fd;
        record->flags = 1u | (flags & 0x008u ? 0x20u : 0u);
    }
    if (fd >= 0 && (mode & O_CREAT)) hle_path_changed();
    fprintf(stderr, "[Petz 4] Original _sopen %s (%04x %02x) -> %d\n", name, flags, share, fd);
    RET(fd, 0);
}

static void petz4_stat_descriptor(void) {
    const uint32_t result = A32(1);
    struct stat info;
    if (!guest_range(result, 36)) { errno = EINVAL; RET(-1, 0); }
    if (fstat((int32_t)A32(0), &info)) RET(-1, 0);
    if (info.st_size < 0 || info.st_size > INT32_MAX) { errno = EOVERFLOW; RET(-1, 0); }

    // The original VC6 _stat uses 32-bit file sizes and timestamps.
    memset(hle_ptr(result), 0, 36);
    MEM32(result) = (uint32_t)info.st_dev;
    MEM16(result + 4) = (uint16_t)info.st_ino;
    MEM16(result + 6) = (uint16_t)info.st_mode;
    MEM16(result + 8) = (uint16_t)info.st_nlink;
    MEM16(result + 10) = (uint16_t)info.st_uid;
    MEM16(result + 12) = (uint16_t)info.st_gid;
    MEM32(result + 16) = (uint32_t)info.st_rdev;
    MEM32(result + 20) = (uint32_t)info.st_size;
    MEM32(result + 24) = (int32_t)info.st_atime;
    MEM32(result + 28) = (int32_t)info.st_mtime;
    MEM32(result + 32) = (int32_t)info.st_ctime;
    RET(0, 0);
}

static void petz4_read_descriptor(void) {
    const uint32_t data = A32(1), size = A32(2);
    if (!size) RET(0, 0);
    if (size > INT32_MAX || !guest_range(data, size)) { errno = EINVAL; RET(-1, 0); }
    RET(read((int32_t)A32(0), hle_ptr(data), size), 0);
}

static void petz4_write_descriptor(void) {
    const uint32_t data = A32(1), size = A32(2);
    if (!size) RET(0, 0);
    if (size > INT32_MAX || !guest_range(data, size)) { errno = EINVAL; RET(-1, 0); }
    RET(write((int32_t)A32(0), hle_ptr(data), size), 0);
}

static void petz4_seek_descriptor(void) {
    const off_t position = lseek((int32_t)A32(0), (int32_t)A32(1), A32(2));
    if (position > INT32_MAX) { errno = EOVERFLOW; RET(-1, 0); }
    RET(position, 0);
}

static void petz4_close_descriptor(void) {
    const int fd = A32(0);
    const int result = close(fd);
    struct petz4_fd_record *record = petz4_descriptor(fd);
    if (!result && record) *record = (struct petz4_fd_record){.handle = UINT32_MAX};
    RET(result, 0);
}

static void petz4_copy_bytes(void) {
    const uint32_t output = A32(0), input = A32(1), bytes = A32(2);
    if (bytes && (!guest_range(output, bytes) || !guest_range(input, bytes)))
        hle_fatal("Original Petz 4 copy crossed the browser heap");
    if (bytes) memcpy(hle_ptr(output), hle_ptr(input), bytes);
    RET(output, 0);
}

static void petz4_string_length(void) {
    RET(strlen(guest_string(A32(0), SIZE_MAX)), 0);
}

static void petz4_copy_string(void) {
    const uint32_t output = A32(0);
    const char *input = guest_string(A32(1), SIZE_MAX);
    const size_t bytes = strlen(input) + 1;
    if (!guest_range(output, bytes)) hle_fatal("Original Petz 4 copy crossed the browser heap");
    memcpy(hle_ptr(output), input, bytes);
    RET(output, 0);
}

static void petz4_put_environment(void) {
    const char *assignment = guest_string(A32(0), SIZE_MAX);
    const char *separator = strchr(assignment, '=');
    if (!separator || separator == assignment) { errno = EINVAL; RET(-1, 0); }
    const size_t length = separator - assignment;
    char *name = malloc(length + 1);
    if (!name) RET(-1, 0);
    memcpy(name, assignment, length);
    name[length] = '\0';
    const int result = separator[1] ? setenv(name, separator + 1, 1) : unsetenv(name);
    free(name);
    RET(result, 0);
}

static void petz4_get_environment(void) {
    RETP(getenv(guest_string(A32(0), SIZE_MAX)), 0);
}

static void petz4_uppercase_string(void) {
    char *text = guest_string(A32(0), SIZE_MAX);
    for (char *cursor = text; *cursor; cursor++) *cursor = (char)toupper((unsigned char)*cursor);
    RET(A32(0), 0);
}

static void petz4_begin_thread(void) {
    const uint32_t start = A32(0), stack_size = A32(1), parameter = A32(2);
    const uint32_t arguments[] = {0, stack_size, start, parameter, 0, 0};
    const uint32_t thread = start ? hle_call_guest(hle_resolve("CreateThread"), 6, arguments) : 0;
    RET(thread ? thread : UINT32_MAX, 0);
}
