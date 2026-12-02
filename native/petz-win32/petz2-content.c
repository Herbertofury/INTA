#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <strings.h>

#include "pe_loader.h"
#include "petz2-content.h"
#include "win32hle.h"

struct content_export {
    const char *name;
    uint32_t address;
    uint32_t ordinal;
};

struct content_module {
    const char *name;
    const char *path;
    const struct content_export *exports;
    uint32_t base;
    uint32_t span;
    bool mapped;
};

struct game_import {
    const char *name;
    uint32_t address;
};

struct runtime_import {
    uint32_t slot;
    uint32_t address;
};

#include "petz2-content-registry.inc"

static uint32_t adjust_fdiv_address;

#ifdef PETZ34_NATIVE_FILES
uint32_t petz34_crt_data(const char *name);
#endif

static uint32_t resolve_content_import(const char *name) {
    if (!strcmp(name, "_adjust_fdiv")) return adjust_fdiv_address;
#ifdef PETZ34_NATIVE_FILES
    const uint32_t data = petz34_crt_data(name);
    if (data) return data;
#endif
    for (struct content_module *module = content_modules; module->name; module++) {
        if (!module->mapped) continue;
        int runtime_library = !strcasecmp(module->name, "Msvcirt.dll");
#ifdef PETZ4_NATIVE_RUNTIME
        runtime_library |= !strcasecmp(module->name, "verbassert.dll");
#endif
        if (!runtime_library) continue;
        for (const struct content_export *entry = module->exports; entry->name; entry++) {
            if (!strcmp(name, entry->name)) return entry->address;
        }
    }
    for (const struct game_import *entry = game_imports; entry->name; entry++) {
        if (!strcmp(name, entry->name)) return entry->address;
    }
    return hle_resolve_or_stub(name);
}

static struct content_module *content_from_handle(uint32_t handle) {
    for (struct content_module *module = content_modules; module->name; module++) {
        if (module->mapped && module->base == handle) return module;
    }
    return NULL;
}

uint32_t petz2_load_content(const char *path, uint32_t adjust_fdiv) {
    if (!path) return 0;
    const char *name = path;
    for (const char *position = path; *position; position++) {
        if (*position == '\\' || *position == '/') name = position + 1;
    }
    for (struct content_module *module = content_modules; module->name; module++) {
        if (strcasecmp(name, module->name)) continue;
        if (module->mapped) return module->base;
        pe_image image;
        if (recomp_pe_map(module->path, &image) || image.base != module->base || image.span != module->span) {
            hle_fatal("Could not map the translated original content module %s", module->name);
        }
        adjust_fdiv_address = adjust_fdiv;
        if (recomp_pe_bind(&image, resolve_content_import)) hle_fatal("Could not bind %s", module->name);
        if (hle_module_add(path, image.base, image.resource_rva, image.resource_size, 0) < 0) {
            hle_fatal("Could not register the original content module %s", module->name);
        }
        module->mapped = true;
        uint32_t parameters[] = {image.base, 1, 0};
        if (image.entry != image.base && !hle_call_guest(image.entry, 3, parameters)) {
            hle_fatal("The original load entry refused %s", module->name);
        }
        fprintf(stderr, "[petz2] Original content initialized: %s\n", module->name);
        return module->base;
    }
    return 0;
}

uint32_t petz2_content_export(uint32_t handle, uint32_t name) {
    const struct content_module *module = content_from_handle(handle);
    if (!module) return 0;
    const char *symbol = name >= 0x10000u ? hle_ptr(name) : NULL;
    for (const struct content_export *entry = module->exports; entry->name; entry++) {
        if (symbol ? !strcmp(symbol, entry->name) : name == entry->ordinal) return entry->address;
    }
    return 0;
}

bool petz2_content_range(uint32_t first, uint32_t last) {
    for (const struct content_module *module = content_modules; module->name; module++) {
        if (module->mapped && first >= module->base && last <= module->base + module->span) return true;
    }
    return false;
}

bool petz2_content_handle(uint32_t handle) { return content_from_handle(handle) != NULL; }

void petz2_bind_runtime(uint32_t adjust_fdiv) {
    if (!runtime_imports[0].slot) return;
    if (!petz2_load_content("Msvcirt.dll", adjust_fdiv)) hle_fatal("Could not load the original MSVCIRT library");
    for (const struct runtime_import *entry = runtime_imports; entry->slot; entry++) {
        MEM32(entry->slot) = entry->address;
    }
}
