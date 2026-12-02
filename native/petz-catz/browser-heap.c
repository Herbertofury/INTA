/* The memory manager below comes from pcrecomp runtime/win16/host/win16_impl.c. */
#include "segments.h"
#include "ne_resources.h"
#define IMPL_LOG(...) ((void)0)
static inline uint16_t a16(CPU *cpu, int off) {return mem_read16(cpu, cpu->ss, (uint16_t)(cpu->sp + 4 + off));}
static inline uint32_t a32(CPU *cpu, int off) {return (uint32_t)a16(cpu, off) | ((uint32_t)a16(cpu, off + 2) << 16);}
static inline void ret(CPU *cpu, int purge) {cpu->sp += 4 + purge;}
/* ===== KERNEL: memory (handle == selector) =====
 * A real free-list allocator over the flat heap, NOT a pure bump allocator: the
 * Borland RTL startup probes free memory by GlobalAlloc'ing 4K blocks until
 * failure, then GlobalFree's them all and allocates its real heap. Without
 * reclaiming freed blocks the probe permanently drains the heap and the next
 * allocation (in _setargv) fails. Per-selector size lets GlobalSize be exact
 * and GlobalReAlloc copy. Freed blocks are reused first-fit (uniform probe
 * blocks reuse perfectly); no splitting (fine for bring-up). */
static uint32_t g_sel_size[0x10000];   /* requested size per live selector */
static uint32_t g_sel_base[0x10000];   /* flat base per selector (for free)   */
#define MAX_FREE 16384
static uint32_t fl_base[MAX_FREE], fl_size[MAX_FREE];
static int      fl_n;

static uint16_t galloc(CPU *cpu, uint32_t bytes) {
    if (bytes == 0) bytes = 1;
    uint32_t need = (bytes + 0xF) & ~0xFu;
    /* first-fit over freed blocks */
    for (int i = 0; i < fl_n; i++) {
        if (fl_size[i] >= need) {
            uint32_t base = fl_base[i], bsz = fl_size[i];
            fl_base[i] = fl_base[--fl_n]; fl_size[i] = fl_size[fl_n];
            if (cpu->next_sel == 0) return 0;
            uint16_t s = cpu->next_sel++;
            cpu->sel_base[s] = base; g_sel_base[s] = base; g_sel_size[s] = bsz;
            /* A reused block over 64 KB needs its tiles too, as a fresh one
               gets them (cpu_alloc_selector): huge-pointer code reaches the
               second 64 KB as sel+1. Without them sel+1 was whatever selector
               came next, and Space Bucks' file reader (_lread in 32 KB steps
               through a huge pointer) wrote its fourth chunk of credit4.lbm
               into an unrelated block below the stack. */
            cpu_tile_selectors(cpu, s, base, need);
            /* Blocks off the free list still hold the previous tenant's bytes.
               Real KERNEL grows the heap with fresh (zero) pages, and this
               engine leans on that: XApt's on-screen rect at +0xE8 is read by
               XApt::UpdateSprites before anything writes it, so a dirty block
               seeded the frame's update rect with whatever text had been there
               ('ss' -> 29555). That rect drove the draw port's origin, the
               source rect went negative, and XCopyBits' clip shifted the
               destination by the difference -- stamping the pet at a wrong
               offset that changed every frame. Hand back clean memory. */
            if (base < cpu->mem_size) {
                uint32_t n = bsz;
                if (n > cpu->mem_size - base) n = cpu->mem_size - base;
                memset(cpu->mem + base, 0, n);
            }
            return s;
        }
    }
    uint16_t s = cpu_alloc_selector(cpu, need);   /* bump fresh */
    if (s) { g_sel_base[s] = cpu->sel_base[s]; g_sel_size[s] = need; }
    else { static int told; if (!told++) fprintf(stderr,
        "[win16] galloc(%u) FAILED: next_sel=%04X heap_next=%u heap_end=%u freelist=%d\n",
        (unsigned)bytes, cpu->next_sel, (unsigned)cpu->heap_next,
        (unsigned)cpu->heap_end, fl_n); }
    return s;
}

/* GMEM_ZEROINIT. The engine relies on it: ball records are accumulated into
 * (`add es:[bx+0x1A], ax`), never assigned, so a block handed back off the free
 * list still holding a previous tenant's bytes yields plausible-looking but
 * wrong geometry rather than an obvious failure. The Borland RTL's startup
 * free-memory probe allocates and frees 4 KB blocks, so the free list is
 * already dirty by the time the engine allocates anything. */
#define GMEM_ZEROINIT 0x0040

static void gzero(CPU *cpu, uint16_t sel) {
    if (!sel) return;
    uint32_t base = g_sel_base[sel], n = g_sel_size[sel];
    if (base >= cpu->mem_size) return;
    if (n > cpu->mem_size - base) n = cpu->mem_size - base;
    memset(cpu->mem + base, 0, n);
}

static void gfree(CPU *cpu, uint16_t sel) {
    if (!sel || !g_sel_size[sel]) return;
    if (fl_n < MAX_FREE) { fl_base[fl_n] = g_sel_base[sel]; fl_size[fl_n] = g_sel_size[sel]; fl_n++; }
    IMPL_LOG("[win16] GlobalFree(%04X) freelist=%d\n", sel, fl_n);
    g_sel_size[sel] = 0;
}

uint16_t inta_alloc_bitmap(CPU *cpu, uint32_t bytes) { return galloc(cpu, bytes); }
uint32_t inta_allocation_size(uint16_t selector) { return g_sel_size[selector]; }
void inta_free_bitmap(CPU *cpu, uint16_t selector) { gfree(cpu, selector); }

void KERNEL_GLOBALALLOC(CPU *cpu) {
    uint16_t wFlags = a16(cpu, 4);
    uint32_t bytes  = a32(cpu, 0);
    uint16_t sel    = galloc(cpu, bytes);
    if (wFlags & GMEM_ZEROINIT) gzero(cpu, sel);
    IMPL_LOG("[win16] GlobalAlloc(flags=%04X, %u) -> %04X\n", wFlags, bytes, sel);
    cpu->ax = sel;                          /* handle */
    if (sel) cpu->flags &= ~FLAG_CF; else cpu->flags |= FLAG_CF;
    ret(cpu, 6);
}

void KERNEL_GLOBALREALLOC(CPU *cpu) {
    uint16_t hMem  = a16(cpu, 6);
    uint32_t bytes = a32(cpu, 2);
    if (bytes == 0) bytes = 1;
    uint32_t old = (hMem ? g_sel_size[hMem] : 0);
    if (bytes <= old) {                     /* fits: keep handle */
        cpu->ax = hMem;
    } else {                                /* grow: new block, copy, free old */
        uint16_t nsel = galloc(cpu, bytes);
        if (nsel && hMem) {
            /* Flat: a 16-bit offset wrapped a block over 64 KB onto itself. */
            memmove(cpu->mem + cpu->sel_base[nsel], cpu->mem + cpu->sel_base[hMem], old);
            gfree(cpu, hMem);
        }
        cpu->ax = nsel;
    }
    if (cpu->ax) cpu->flags &= ~FLAG_CF; else cpu->flags |= FLAG_CF;
    ret(cpu, 8);
}

void KERNEL_GLOBALFREE(CPU *cpu) {
    uint16_t hMem = a16(cpu, 0);
    gfree(cpu, hMem);
    cpu->ax = 0;                            /* NULL == success */
    ret(cpu, 2);
}

void KERNEL_GLOBALLOCK(CPU *cpu) {          /* -> far ptr DX:AX = handle:0000 */
    uint16_t hMem = a16(cpu, 0);
    cpu->dx = hMem; cpu->ax = 0;
    ret(cpu, 2);
}

void KERNEL_GLOBALUNLOCK(CPU *cpu) { cpu->ax = 0; ret(cpu, 2); }

/* GetFreeSpace(flags) -> DX:AX bytes free in the global heap. A game checks it
 * at startup (SimAnt: "not enough memory to run" on 0): report 16 MB, a
 * well-equipped 1993 machine, not the host's gigabytes, which a 32-bit
 * DWORD would wrap or a game might multiply. */
void KERNEL_GETFREESPACE(CPU *cpu) { cpu->dx = 0x0100; cpu->ax = 0; ret(cpu, 2); }

/* GlobalCompact(dwMinFree) -> the largest free block, the same 16 MB. SimAnt
 * calls it after loading its art and stops with "Fatal Error" on 0. */
void KERNEL_GLOBALCOMPACT(CPU *cpu) { cpu->dx = 0x0100; cpu->ax = 0; ret(cpu, 4); }

/* LockSegment(seg) -> the segment, locked; -1 means the caller's DS. Nothing
 * moves here, so there is nothing to lock. */
void KERNEL_LOCKSEGMENT(CPU *cpu) {
    uint16_t s = a16(cpu, 0);
    cpu->ax = s == 0xFFFF ? cpu->ds : s;
    ret(cpu, 2);
}
void KERNEL_UNLOCKSEGMENT(CPU *cpu) { cpu->ax = 0; ret(cpu, 2); }

void KERNEL_GLOBALSIZE(CPU *cpu) {          /* -> DWORD size in DX:AX */
    uint16_t hMem = a16(cpu, 0);
    uint32_t sz = (hMem ? g_sel_size[hMem] : 0);
    cpu->ax = (uint16_t)sz; cpu->dx = (uint16_t)(sz >> 16);
    ret(cpu, 2);
}

void KERNEL_GLOBALHANDLE(CPU *cpu) {        /* -> DX:AX = selector:handle (same) */
    uint16_t sel = a16(cpu, 0);
    cpu->dx = sel; cpu->ax = sel;
    ret(cpu, 2);
}

void TOOLHELP_GLOBALENTRYHANDLE(CPU *cpu) {
    const uint16_t handle = a16(cpu, 0), off = a16(cpu, 2), seg = a16(cpu, 4);
    const uint32_t length = g_sel_size[handle];
    cpu->ax = handle && length && seg;
    if (cpu->ax) {
        const uint16_t values[18] = {36,0,0,handle,(uint16_t)length,(uint16_t)(length >> 16),handle,0,0,0,0,handle};
        for (uint16_t i = 0; i < 18; i++) mem_write16(cpu, seg, off + i * 2, values[i]);
    }
    ret(cpu, 6);
}

void KERNEL_LOADRESOURCE(CPU *cpu) {
    uint32_t length = 0;
    const uint8_t *bytes = ne_resource_bytes(a16(cpu, 0), &length);
    cpu->ax = bytes ? galloc(cpu, length) : 0;
    if (cpu->ax) memcpy(cpu->mem + cpu->sel_base[cpu->ax], bytes, length);
    ret(cpu, 4);
}

void KERNEL_LOCKRESOURCE(CPU *cpu) {
    const uint16_t handle = a16(cpu, 0);
    cpu->dx = g_sel_size[handle] ? handle : 0;
    cpu->ax = 0;
    ret(cpu, 2);
}

void KERNEL_FREERESOURCE(CPU *cpu) {
    gfree(cpu, a16(cpu, 0));
    cpu->ax = 0;
    ret(cpu, 2);
}

void KERNEL_SIZEOFRESOURCE(CPU *cpu) {
    uint32_t length = 0;
    ne_resource_bytes(a16(cpu, 0), &length);
    cpu->ax = (uint16_t)length;
    cpu->dx = (uint16_t)(length >> 16);
    ret(cpu, 4);
}
