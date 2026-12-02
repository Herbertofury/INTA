#ifndef PETZ2_CONTENT_H
#define PETZ2_CONTENT_H

#include <stdbool.h>
#include <stdint.h>

uint32_t petz2_load_content(const char *path, uint32_t adjust_fdiv);
uint32_t petz2_content_export(uint32_t handle, uint32_t name);
void petz2_bind_runtime(uint32_t adjust_fdiv);
bool petz2_content_range(uint32_t first, uint32_t last);
bool petz2_content_handle(uint32_t handle);

#endif
