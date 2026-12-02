#ifndef INTA_PETZ_STATIC_TAIL_H
#define INTA_PETZ_STATIC_TAIL_H

/* A guest JMP has no return to observe. Keep dispatch and profiling on entry
 * and leave the following call in tail position for the Wasm optimizer. */
#define TAIL_FN(address) do { \
    const uint32_t target_index_ = FIDX(address); \
    if (recomp_profile_enabled) \
        return recomp_call(c, recomp_func_addrs[target_index_]); \
    if (__atomic_load_n(&recomp_hooked[target_index_], __ATOMIC_ACQUIRE)) \
        return recomp_hook_ptrs[target_index_](c, target_index_); \
    return FN(address)(c); \
} while (0)

#endif
