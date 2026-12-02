#include "cpu.h"

void original_add_allele_state(CPU *cpu);
void original_has_allele_state(CPU *cpu);
void original_adjust_allele_weight(CPU *cpu);

typedef struct {
    uint32_t vtable;
    uint32_t states;
    uint32_t unused;
    int32_t weight;
    uint8_t modifier;
} AlleleFields;

_Static_assert(__builtin_offsetof(AlleleFields, states) == 0x04, "original states offset");
_Static_assert(__builtin_offsetof(AlleleFields, weight) == 0x0c, "original weight offset");
_Static_assert(__builtin_offsetof(AlleleFields, modifier) == 0x10, "original modifier offset");

uint32_t petz_add_allele_state(uint32_t states, int32_t state) {
    AlleleFields allele = {.states = states};
    uint32_t stack[] = {0, state};
    CPU cpu = {.ecx = (uintptr_t)&allele, .esp = (uintptr_t)stack};
    original_add_allele_state(&cpu);
    return allele.states;
}

int petz_has_allele_state(uint32_t states, int32_t state) {
    AlleleFields allele = {.states = states};
    uint32_t stack[] = {0, state};
    CPU cpu = {.ecx = (uintptr_t)&allele, .esp = (uintptr_t)stack};
    original_has_allele_state(&cpu);
    return R8L(cpu.eax);
}

int32_t petz_adjust_allele_weight(int32_t weight, uint8_t modifier, int32_t percentage) {
    AlleleFields allele = {.weight = weight, .modifier = modifier};
    uint32_t stack[] = {0, percentage};
    CPU cpu = {.ecx = (uintptr_t)&allele, .esp = (uintptr_t)stack};
    original_adjust_allele_weight(&cpu);
    return (int32_t)cpu.eax;
}
