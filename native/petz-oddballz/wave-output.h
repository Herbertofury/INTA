/* Win16 WaveMix runs in the lifted game. This is its browser waveOut device. */
enum {
    WAVE_HANDLE = 0x3100,
    WAVE_OK = 0,
    WAVE_BAD_DEVICE = 2,
    WAVE_ALLOCATED = 4,
    WAVE_BAD_HANDLE = 5,
    WAVE_NO_MEMORY = 7,
    WAVE_NOT_SUPPORTED = 8,
    WAVE_BAD_PARAMETER = 11,
    WAVE_BAD_FORMAT = 32,
    WAVE_STILL_PLAYING = 33,
    WAVE_UNPREPARED = 34,
    WAVE_HEADER_DONE = 1,
    WAVE_HEADER_PREPARED = 2,
    WAVE_HEADER_BEGIN_LOOP = 4,
    WAVE_HEADER_END_LOOP = 8,
    WAVE_HEADER_IN_QUEUE = 16,
    WAVE_NOTIFY_OPEN = 0x03BB,
    WAVE_NOTIFY_CLOSE = 0x03BC,
    WAVE_NOTIFY_DONE = 0x03BD,
    WAVE_CALLBACK_WINDOW = 1,
    WAVE_CALLBACK_FUNCTION = 3
};

typedef struct {
    uint32_t ticket, length;
    uint16_t segment, offset;
} OddballzWaveBuffer;

static struct {
    uint32_t rate, callback, instance, completed, ticket;
    uint16_t channels, bits, callback_type;
    int open;
    OddballzWaveBuffer buffers[16];
} wave_output;

EM_JS(int, wave_sink_available, (), {
    return typeof Module.onWaveOutput === 'function' && typeof Module.onWaveControl === 'function';
});

EM_JS(void, wave_control, (int command), {
    Module.onWaveControl?.(['pause', 'resume', 'reset'][command]);
});

EM_JS(int, wave_submit, (const uint8_t *pcm, uint32_t length, uint32_t rate, uint16_t channels,
                         uint16_t bits, uint32_t ticket), {
    try {
        const playback = Module.onWaveOutput(HEAPU8.slice(pcm, pcm + length), rate, channels, bits);
        if (playback === false) return 0;
        Promise.resolve(playback).then(
            () => Module._inta_oddballz_wave_done(ticket, 1),
            () => Module._inta_oddballz_wave_done(ticket, 0)
        );
        return 1;
    } catch (error) {
        console.warn('Oddballz WaveMix audio could not be queued', error);
        return 0;
    }
});

static void wave_return(CPU *cpu, uint16_t result, uint16_t bytes) {
    cpu->ax = result;
    cpu->sp += 4 + bytes;
}

static void wave_notify(CPU *cpu, uint16_t message, uint32_t header) {
    if (wave_output.callback_type == WAVE_CALLBACK_WINDOW) {
        enqueue_message((uint16_t)wave_output.callback, message, WAVE_HANDLE, header);
    } else if (wave_output.callback_type == WAVE_CALLBACK_FUNCTION) {
        const uint16_t segment = wave_output.callback >> 16;
        if (!segment) return;
        CPU saved = *cpu;
        for (unsigned i = 0; i < RECOMP_NUM_MODULES; i++) {
            const RecompModule *module = &RECOMP_MODULES[i];
            if (segment >= module->first_seg && segment <= module->last_seg) {
                cpu->ds = cpu->es = module->dgroup;
                break;
            }
        }
        push16(cpu, WAVE_HANDLE);
        push16(cpu, message);
        push32(cpu, wave_output.instance);
        push32(cpu, header);
        push32(cpu, 0);
        push16(cpu, cpu->cs);
        push16(cpu, 0);
        dispatch_far(cpu, segment, (uint16_t)wave_output.callback);
        /* Preserve any global selector allocations performed by the callback. */
        saved.heap_next = cpu->heap_next;
        saved.next_sel = cpu->next_sel;
        *cpu = saved;
    }
}

static void wave_complete(CPU *cpu, OddballzWaveBuffer *buffer, int played) {
    const uint16_t segment = buffer->segment, offset = buffer->offset;
    const uint32_t length = buffer->length;
    buffer->ticket = 0;
    if (played) wave_output.completed += length;
    const uint32_t flags = mem_read32(cpu, segment, offset + 16);
    mem_write32(cpu, segment, offset + 16, (flags & ~WAVE_HEADER_IN_QUEUE) | WAVE_HEADER_DONE);
    wave_notify(cpu, WAVE_NOTIFY_DONE, ((uint32_t)segment << 16) | offset);
}

void inta_oddballz_wave_done(uint32_t ticket, int played) {
    if (!wave_output.open || !ticket) return;
    for (unsigned i = 0; i < sizeof wave_output.buffers / sizeof wave_output.buffers[0]; i++) {
        OddballzWaveBuffer *buffer = &wave_output.buffers[i];
        if (buffer->ticket != ticket) continue;
        wave_complete(&engine_cpu, buffer, played);
        return;
    }
}

void MMSYSTEM_WAVEOUTGETNUMDEVS(CPU *cpu) {
    const uint16_t count = wave_sink_available() ? 1 : 0;
    fprintf(stderr, "Oddballz WaveMix waveOutGetNumDevs -> %u\n", count);
    wave_return(cpu, count, 0);
}

void MMSYSTEM_WAVEOUTGETDEVCAPS(CPU *cpu) {
    const uint16_t size = argument(cpu, 0), segment = argument(cpu, 4), offset = argument(cpu, 2);
    const uint16_t device = argument(cpu, 6);
    if ((device && device != UINT16_MAX) || !wave_sink_available()) {
        wave_return(cpu, WAVE_BAD_DEVICE, 8);
        return;
    }
    if (!segment || !size) {
        wave_return(cpu, WAVE_BAD_PARAMETER, 8);
        return;
    }
    const uint8_t caps[48] = {
        [4] = 0x0A, [5] = 3,
        [6] = 'B', 'r', 'o', 'w', 's', 'e', 'r', ' ', 'P', 'C', 'M',
        [38] = 0xFF, [39] = 0x0F, [42] = 2
    };
    for (uint16_t i = 0; i < size && i < sizeof caps; i++) mem_write8(cpu, segment, offset + i, caps[i]);
    wave_return(cpu, WAVE_OK, 8);
}

void MMSYSTEM_WAVEOUTOPEN(CPU *cpu) {
    const uint32_t flags = long_argument(cpu, 0);
    const uint16_t format = argument(cpu, 14), offset = argument(cpu, 12);
    const uint16_t device = argument(cpu, 16), output = argument(cpu, 20);
    const uint16_t type = (flags >> 16) & 7;
    const uint16_t channels = format ? mem_read16(cpu, format, offset + 2) : 0;
    const uint16_t bits = format ? mem_read16(cpu, format, offset + 14) : 0;
    const uint32_t rate = format ? mem_read32(cpu, format, offset + 4) : 0;
    uint16_t result = WAVE_OK;
    if ((device && device != UINT16_MAX) || !wave_sink_available()) result = WAVE_BAD_DEVICE;
    else if (!format || mem_read16(cpu, format, offset) != 1 || !channels || channels > 2 ||
        (bits != 8 && bits != 16) || rate < 8000 || rate > 48000 ||
        mem_read16(cpu, format, offset + 12) != channels * (bits / 8)) result = WAVE_BAD_FORMAT;
    else if (!(flags & 1)) {
        if (wave_output.open) result = WAVE_ALLOCATED;
        else if (!output || (type && type != WAVE_CALLBACK_WINDOW && type != WAVE_CALLBACK_FUNCTION))
            result = WAVE_BAD_PARAMETER;
        else {
            wave_output.rate = rate;
            wave_output.channels = channels;
            wave_output.bits = bits;
            wave_output.callback_type = type;
            wave_output.callback = long_argument(cpu, 8);
            wave_output.instance = long_argument(cpu, 4);
            wave_output.completed = 0;
            wave_output.open = 1;
            mem_write16(cpu, output, argument(cpu, 18), WAVE_HANDLE);
            wave_notify(cpu, WAVE_NOTIFY_OPEN, 0);
        }
    }
    fprintf(stderr, "Oddballz WaveMix waveOutOpen %lu Hz %u-channel %u-bit callback %u -> %u [%04X:%04X DS %04X SS %04X FLAGS %08lX]\n",
            (unsigned long)rate, channels, bits, type, result, format, offset, cpu->ds, cpu->ss, (unsigned long)flags);
    wave_return(cpu, result, 22);
}

static uint16_t wave_header_status(CPU *cpu, uint16_t segment, uint32_t flags) {
    if (argument(cpu, 6) != WAVE_HANDLE || !wave_output.open) return WAVE_BAD_HANDLE;
    if (!segment || argument(cpu, 0) < 32) return WAVE_BAD_PARAMETER;
    if (flags & WAVE_HEADER_IN_QUEUE) return WAVE_STILL_PLAYING;
    return WAVE_OK;
}

static void wave_prepare_header(CPU *cpu, int prepared) {
    const uint16_t segment = argument(cpu, 4), offset = argument(cpu, 2);
    const uint32_t flags = segment ? mem_read32(cpu, segment, offset + 16) : 0;
    const uint16_t result = wave_header_status(cpu, segment, flags);
    if (result == WAVE_OK) {
        const uint32_t updated = prepared ? flags | WAVE_HEADER_PREPARED : flags & ~WAVE_HEADER_PREPARED;
        mem_write32(cpu, segment, offset + 16, updated);
    }
    wave_return(cpu, result, 8);
}

void MMSYSTEM_WAVEOUTPREPAREHEADER(CPU *cpu) { wave_prepare_header(cpu, 1); }
void MMSYSTEM_WAVEOUTUNPREPAREHEADER(CPU *cpu) { wave_prepare_header(cpu, 0); }

void MMSYSTEM_WAVEOUTWRITE(CPU *cpu) {
    const uint16_t segment = argument(cpu, 4), offset = argument(cpu, 2);
    const uint32_t flags = segment ? mem_read32(cpu, segment, offset + 16) : 0;
    uint16_t result = wave_header_status(cpu, segment, flags);
    if (result == WAVE_OK && !(flags & WAVE_HEADER_PREPARED)) result = WAVE_UNPREPARED;
    if (result == WAVE_OK && flags & (WAVE_HEADER_BEGIN_LOOP | WAVE_HEADER_END_LOOP)) result = WAVE_NOT_SUPPORTED;
    if (result == WAVE_OK) {
        const uint16_t data_segment = mem_read16(cpu, segment, offset + 2);
        const uint32_t start = cpu->sel_base[data_segment] + mem_read16(cpu, segment, offset);
        const uint32_t length = mem_read32(cpu, segment, offset + 4);
        if (!data_segment || cpu->sel_base[data_segment] == RECOMP_GUARD_BASE || !length ||
            start >= cpu->mem_size || length > cpu->mem_size - start ||
            length % (wave_output.channels * (wave_output.bits / 8))) result = WAVE_BAD_PARAMETER;
        else {
            result = WAVE_NO_MEMORY;
            for (unsigned i = 0; i < sizeof wave_output.buffers / sizeof wave_output.buffers[0]; i++) {
                OddballzWaveBuffer *buffer = &wave_output.buffers[i];
                if (buffer->ticket) continue;
                if (++wave_output.ticket == 0) ++wave_output.ticket;
                if (wave_submit(cpu->mem + start, length, wave_output.rate, wave_output.channels,
                                wave_output.bits, wave_output.ticket)) {
                    *buffer = (OddballzWaveBuffer){wave_output.ticket, length, segment, offset};
                    mem_write32(cpu, segment, offset + 16, (flags & ~WAVE_HEADER_DONE) | WAVE_HEADER_IN_QUEUE);
                    result = WAVE_OK;
                }
                break;
            }
        }
    }
    wave_return(cpu, result, 8);
}

void MMSYSTEM_WAVEOUTGETPOSITION(CPU *cpu) {
    const uint16_t size = argument(cpu, 0), offset = argument(cpu, 2), segment = argument(cpu, 4);
    uint16_t result = WAVE_OK;
    if (argument(cpu, 6) != WAVE_HANDLE || !wave_output.open) result = WAVE_BAD_HANDLE;
    else if (!segment || size < 6) result = WAVE_BAD_PARAMETER;
    else {
        const uint32_t sample_size = wave_output.channels * (wave_output.bits / 8);
        const uint32_t samples = wave_output.completed / sample_size;
        uint16_t unit = mem_read16(cpu, segment, offset);
        uint32_t position;
        if (unit == 2) position = samples;
        else if (unit == 4) position = wave_output.completed;
        else {
            unit = 1;
            position = (uint32_t)((uint64_t)samples * 1000 / wave_output.rate);
        }
        mem_write16(cpu, segment, offset, unit);
        mem_write32(cpu, segment, offset + 2, position);
    }
    wave_return(cpu, result, 8);
}

static int wave_control_valid(CPU *cpu) { return wave_output.open && argument(cpu, 0) == WAVE_HANDLE; }

void MMSYSTEM_WAVEOUTPAUSE(CPU *cpu) {
    if (wave_control_valid(cpu)) { wave_control(0); wave_return(cpu, WAVE_OK, 2); }
    else wave_return(cpu, WAVE_BAD_HANDLE, 2);
}

void MMSYSTEM_WAVEOUTRESTART(CPU *cpu) {
    if (wave_control_valid(cpu)) { wave_control(1); wave_return(cpu, WAVE_OK, 2); }
    else wave_return(cpu, WAVE_BAD_HANDLE, 2);
}

void MMSYSTEM_WAVEOUTRESET(CPU *cpu) {
    if (!wave_control_valid(cpu)) { wave_return(cpu, WAVE_BAD_HANDLE, 2); return; }
    wave_control(2);
    for (unsigned i = 0; i < sizeof wave_output.buffers / sizeof wave_output.buffers[0]; i++)
        if (wave_output.buffers[i].ticket) wave_complete(cpu, &wave_output.buffers[i], 0);
    wave_output.completed = 0;
    wave_return(cpu, WAVE_OK, 2);
}

void MMSYSTEM_WAVEOUTCLOSE(CPU *cpu) {
    if (!wave_control_valid(cpu)) { wave_return(cpu, WAVE_BAD_HANDLE, 2); return; }
    for (unsigned i = 0; i < sizeof wave_output.buffers / sizeof wave_output.buffers[0]; i++) {
        if (wave_output.buffers[i].ticket) { wave_return(cpu, WAVE_STILL_PLAYING, 2); return; }
    }
    wave_notify(cpu, WAVE_NOTIFY_CLOSE, 0);
    wave_output.open = 0;
    wave_return(cpu, WAVE_OK, 2);
}
