/* Read-only Win16 MMIO for the original WaveMix DLL's RIFF resources. */
enum {
    MMIO_FIRST_HANDLE = 0x3200,
    MMIO_CANNOT_OPEN = 257,
    MMIO_CHUNK_NOT_FOUND = 265,
    MMIO_MEMORY = 0x204D454D,
    MMIO_RIFF = 0x46464952,
    MMIO_LIST = 0x5453494C
};

typedef struct {
    FILE *file;
    uint32_t memory, length, position;
} OddballzRiffStream;

static OddballzRiffStream mmio_streams[16];

static OddballzRiffStream *mmio_stream(uint16_t handle) {
    if (handle < MMIO_FIRST_HANDLE || handle >= MMIO_FIRST_HANDLE + sizeof mmio_streams / sizeof mmio_streams[0])
        return NULL;
    OddballzRiffStream *stream = &mmio_streams[handle - MMIO_FIRST_HANDLE];
    return stream->length ? stream : NULL;
}

static uint32_t mmio_dword(const uint8_t *bytes) {
    return (uint32_t)bytes[0] | ((uint32_t)bytes[1] << 8) |
           ((uint32_t)bytes[2] << 16) | ((uint32_t)bytes[3] << 24);
}

static int mmio_read_at(CPU *cpu, const OddballzRiffStream *stream, uint32_t from, void *to, uint32_t length) {
    if (from > stream->length || length > stream->length - from) return 0;
    if (stream->file)
        return fseek(stream->file, from, SEEK_SET) == 0 && fread(to, 1, length, stream->file) == length;
    memmove(to, cpu->mem + stream->memory + from, length);
    return 1;
}

void MMSYSTEM_MMIOOPEN(CPU *cpu) {
    const uint32_t flags = long_argument(cpu, 0);
    const uint16_t info = argument(cpu, 6), offset = argument(cpu, 4);
    const uint16_t filename = argument(cpu, 10);
    OddballzRiffStream candidate = {0};
    uint16_t result = 0;
    if (!(flags & 0x1003)) {
        if (info && mem_read32(cpu, info, offset + 4) == MMIO_MEMORY) {
            const uint16_t selector = mem_read16(cpu, info, offset + 22);
            candidate.memory = cpu->sel_base[selector] + mem_read16(cpu, info, offset + 20);
            const uint32_t size = mem_read32(cpu, info, offset + 16);
            if (selector && cpu->sel_base[selector] != RECOMP_GUARD_BASE && candidate.memory < cpu->mem_size &&
                size <= cpu->mem_size - candidate.memory) candidate.length = size;
        } else if (filename) {
            char guest[260], path[320];
            guest_string(cpu, filename, argument(cpu, 8), guest, sizeof guest);
            if (map_game_path(guest, path, sizeof path)) candidate.file = fopen(path, "rb");
            if (candidate.file && fseek(candidate.file, 0, SEEK_END) == 0) {
                const long length = ftell(candidate.file);
                if (length > 0) candidate.length = (uint32_t)length;
            }
        }
    }
    if (candidate.length) {
        for (unsigned i = 0; i < sizeof mmio_streams / sizeof mmio_streams[0]; i++) {
            if (mmio_streams[i].length) continue;
            mmio_streams[i] = candidate;
            result = MMIO_FIRST_HANDLE + i;
            break;
        }
    }
    if (!result && candidate.file) fclose(candidate.file);
    if (info) mem_write16(cpu, info, offset + 12, result ? 0 : MMIO_CANNOT_OPEN);
    wave_return(cpu, result, 12);
}

void MMSYSTEM_MMIOCLOSE(CPU *cpu) {
    OddballzRiffStream *stream = mmio_stream(argument(cpu, 2));
    if (stream) {
        if (stream->file) fclose(stream->file);
        *stream = (OddballzRiffStream){0};
    }
    wave_return(cpu, stream ? WAVE_OK : WAVE_BAD_HANDLE, 4);
}

void MMSYSTEM_MMIOREAD(CPU *cpu) {
    OddballzRiffStream *stream = mmio_stream(argument(cpu, 8));
    const uint16_t selector = argument(cpu, 6);
    const uint32_t address = cpu->sel_base[selector] + argument(cpu, 4);
    const int32_t requested = (int32_t)long_argument(cpu, 0);
    uint32_t result = UINT32_MAX;
    if (stream && selector && cpu->sel_base[selector] != RECOMP_GUARD_BASE && requested >= 0 && address < cpu->mem_size) {
        const uint32_t available = stream->length - stream->position;
        const uint32_t size = (uint32_t)requested < available ? (uint32_t)requested : available;
        if (size <= cpu->mem_size - address && mmio_read_at(cpu, stream, stream->position, cpu->mem + address, size)) {
            stream->position += size;
            result = size;
        }
    }
    cpu->dx = (uint16_t)(result >> 16);
    wave_return(cpu, (uint16_t)result, 10);
}

void MMSYSTEM_MMIODESCEND(CPU *cpu) {
    OddballzRiffStream *stream = mmio_stream(argument(cpu, 10));
    const uint16_t flags = argument(cpu, 0), parent = argument(cpu, 4), parent_offset = argument(cpu, 2);
    const uint16_t chunk = argument(cpu, 8), offset = argument(cpu, 6);
    if (!stream || !chunk) { wave_return(cpu, WAVE_BAD_PARAMETER, 12); return; }
    uint32_t end = stream->length;
    if (parent) {
        const uint64_t parent_end = (uint64_t)mem_read32(cpu, parent, parent_offset + 12) +
                                    mem_read32(cpu, parent, parent_offset + 4);
        if (parent_end < end) end = (uint32_t)parent_end;
    }
    uint16_t result = MMIO_CHUNK_NOT_FOUND;
    while (stream->position <= end && end - stream->position >= 8) {
        uint8_t header[8];
        if (!mmio_read_at(cpu, stream, stream->position, header, sizeof header)) break;
        const uint32_t id = mmio_dword(header), size = mmio_dword(header + 4);
        const uint32_t data = stream->position + sizeof header;
        if (size > end - data) break;
        const int container = id == MMIO_RIFF || id == MMIO_LIST;
        if (container && (size < 4 || !mmio_read_at(cpu, stream, data, header, 4))) break;
        const uint32_t form = container ? mmio_dword(header) : 0;
        const int found = flags & 0x10 ? id == mem_read32(cpu, chunk, offset) :
            flags & 0x20 ? id == MMIO_RIFF && form == mem_read32(cpu, chunk, offset + 8) :
            flags & 0x40 ? id == MMIO_LIST && form == mem_read32(cpu, chunk, offset + 8) : 1;
        if (found) {
            mem_write32(cpu, chunk, offset, id);
            mem_write32(cpu, chunk, offset + 4, size);
            mem_write32(cpu, chunk, offset + 8, form);
            mem_write32(cpu, chunk, offset + 12, data);
            mem_write32(cpu, chunk, offset + 16, 0);
            stream->position = data + (container ? 4 : 0);
            result = WAVE_OK;
            break;
        }
        if (size == end - data) break;
        stream->position = data + size + (size & 1);
    }
    wave_return(cpu, result, 12);
}

void MMSYSTEM_MMIOASCEND(CPU *cpu) {
    OddballzRiffStream *stream = mmio_stream(argument(cpu, 6));
    const uint16_t chunk = argument(cpu, 4), offset = argument(cpu, 2);
    if (!stream || !chunk) { wave_return(cpu, WAVE_BAD_PARAMETER, 8); return; }
    uint64_t end = (uint64_t)mem_read32(cpu, chunk, offset + 12) + mem_read32(cpu, chunk, offset + 4);
    end += end & 1;
    stream->position = end < stream->length ? (uint32_t)end : stream->length;
    wave_return(cpu, WAVE_OK, 8);
}
