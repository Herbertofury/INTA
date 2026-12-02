/* The synchronous Win32 ACM interface used by the original Petz II engine. */
#include <limits.h>
#include <stdbool.h>
#include <string.h>
#include <SDL2/SDL.h>
#include "win32hle.h"

enum {
    pcm = 1, ms_adpcm = 2, ima_adpcm = 17,
    invalid_handle = 5, out_of_memory = 7, not_supported = 8, invalid_parameter = 11,
    not_possible = 512, unprepared = 514,
    stream_base = 0x100acd00u, stream_count = 16,
    status_prepared = 0x00020000u, status_done = 0x00010000u,
    wave_format_size = 18, max_format_size = 50, stream_header_size = 84,
};

typedef struct {
    uint8_t format[max_format_size];
    uint16_t format_size, block_size, samples_per_block, output_bits;
    uint32_t frequency;
} Conversion;

static Conversion streams[stream_count];

static uint32_t output_bytes(Conversion *stream) {
    return (uint32_t)stream->samples_per_block * (stream->output_bits / 8u);
}

static Conversion *get_stream(uint32_t handle) {
    uint32_t index = handle - stream_base;
    if (index >= stream_count || !streams[index].format_size) return NULL;
    return &streams[index];
}

static void acm_metrics(void) {
    if (A32(0)) RET(invalid_handle, 3);
    if (A32(1) != 50) RET(not_supported, 3); /* ACM_METRIC_MAX_SIZE_FORMAT */
    if (!A32(2)) RET(invalid_parameter, 3);
    MEM32(A32(2)) = max_format_size;
    RET(0, 3);
}

static bool read_conversion(uint32_t source, uint16_t bits, Conversion *stream) {
    uint16_t codec = MEM16(source);
    uint16_t extra = MEM16(source + 16);
    uint16_t block = MEM16(source + 12);
    uint32_t frequency = MEM32(source + 4);
    if (MEM16(source + 2) != 1 || MEM16(source + 14) != 4 || !frequency ||
        frequency > INT_MAX / 2 || (bits != 8 && bits != 16) || extra > max_format_size - wave_format_size) return false;
    if (codec == ima_adpcm) {
        if (block < 4 || extra != 2) return false;
    } else if (codec == ms_adpcm) {
        if (block < 7 || extra != 32 || MEM16(source + 20) != 7) return false;
    } else {
        return false;
    }
    uint16_t samples = MEM16(source + 18);
    uint32_t maximum = codec == ima_adpcm ? 1u + (block - 4u) * 2u : 2u + (block - 7u) * 2u;
    if (!samples || samples > maximum) return false;
    stream->format_size = wave_format_size + extra;
    stream->block_size = block;
    stream->samples_per_block = samples;
    stream->output_bits = bits;
    stream->frequency = frequency;
    memcpy(stream->format, hle_ptr(source), stream->format_size);
    return true;
}

static void acm_suggest_format(void) {
    uint32_t source = A32(1), target = A32(2), flags = A32(4);
    if (A32(0)) RET(invalid_handle, 5);
    if (!source || !target || A32(3) < wave_format_size) RET(invalid_parameter, 5);
    uint16_t bits = (flags & 0x00080000u) ? MEM16(target + 14) : 16;
    Conversion stream;
    if ((flags & ~0x000f0000u) || !read_conversion(source, bits, &stream) ||
        ((flags & 0x00010000u) && MEM16(target) != pcm) ||
        ((flags & 0x00020000u) && MEM16(target + 2) != 1) ||
        ((flags & 0x00040000u) && MEM32(target + 4) != stream.frequency)) RET(not_possible, 5);
    MEM16(target) = pcm;
    MEM16(target + 2) = 1;
    MEM32(target + 4) = stream.frequency;
    MEM32(target + 8) = stream.frequency * (bits / 8u);
    MEM16(target + 12) = bits / 8u;
    MEM16(target + 14) = bits;
    MEM16(target + 16) = 0;
    RET(0, 5);
}

static void acm_open(void) {
    uint32_t target_handle = A32(0), source = A32(2), target = A32(3), flags = A32(7);
    bool query = flags & 1u; /* ACM_STREAMOPENF_QUERY */
    if (A32(1)) RET(invalid_handle, 8);
    if ((flags & ~5u) || A32(4) || A32(5) || A32(6)) RET(not_supported, 8);
    if ((!query && !target_handle) || !source || !target) RET(invalid_parameter, 8);
    Conversion stream;
    uint16_t bits = MEM16(target + 14);
    if (MEM16(target) != pcm || MEM16(target + 2) != 1 || MEM16(target + 12) != bits / 8u ||
        !read_conversion(source, bits, &stream) || MEM32(target + 4) != stream.frequency) RET(not_possible, 8);
    if (query) RET(0, 8);
    for (unsigned index = 0; index < stream_count; index++) {
        if (streams[index].format_size) continue;
        streams[index] = stream;
        MEM32(target_handle) = stream_base + index;
        RET(0, 8);
    }
    RET(out_of_memory, 8);
}

static void acm_close(void) {
    Conversion *stream = get_stream(A32(0));
    if (!stream) RET(invalid_handle, 2);
    if (A32(1)) RET(invalid_parameter, 2);
    stream->format_size = 0;
    RET(0, 2);
}

static void acm_size(void) {
    Conversion *stream = get_stream(A32(0));
    uint32_t input = A32(1), output = A32(2), direction = A32(3);
    if (!stream) RET(invalid_handle, 4);
    if (!input || !output || direction > 1) RET(invalid_parameter, 4);
    uint32_t input_block = direction == 0 ? stream->block_size : output_bytes(stream);
    uint32_t output_block = direction == 0 ? output_bytes(stream) : stream->block_size;
    uint64_t size = (((uint64_t)input + input_block - 1) / input_block) * output_block;
    if (size > UINT32_MAX) RET(not_possible, 4);
    MEM32(output) = (uint32_t)size;
    RET(0, 4);
}

static bool valid_header(uint32_t header) {
    return header && MEM32(header) >= stream_header_size && MEM32(header + 12) && MEM32(header + 28);
}

static void acm_prepare(void) {
    if (!get_stream(A32(0))) RET(invalid_handle, 3);
    uint32_t header = A32(1);
    if (!valid_header(header) || A32(2)) RET(invalid_parameter, 3);
    MEM32(header + 4) |= status_prepared;
    RET(0, 3);
}

static void acm_unprepare(void) {
    if (!get_stream(A32(0))) RET(invalid_handle, 3);
    uint32_t header = A32(1);
    if (!valid_header(header) || A32(2)) RET(invalid_parameter, 3);
    MEM32(header + 4) &= ~status_prepared;
    RET(0, 3);
}

static void write_le32(uint8_t *target, uint32_t value) {
    for (unsigned index = 0; index < 4; index++) target[index] = (uint8_t)(value >> (8 * index));
}

/* SDL's original-codec implementations accept RIFF rather than bare blocks.
 * Supply the engine's exact WAVEFORMATEX and compressed bytes to that decoder. */
static uint32_t convert_blocks(Conversion *stream, const uint8_t *source, uint32_t length,
                               uint8_t *target, uint32_t capacity, uint32_t *written) {
    uint32_t header_size = 28u + stream->format_size;
    uint32_t encoded_size = length;
    uint32_t real_samples = UINT32_MAX;
    uint32_t tail = length % stream->block_size;
    if (stream->format[0] == ima_adpcm && tail) {
        /* SDL's truncated-block path can discard complete mono IMA frames.
         * Pad the decoder input and cap output at the original sample count. */
        if (length > INT_MAX - stream->block_size) return not_possible;
        uint32_t frames = tail >= 4 ? 1 + (tail - 4) * 2 : 0;
        if (frames > stream->samples_per_block) frames = stream->samples_per_block;
        real_samples = length / stream->block_size * stream->samples_per_block + frames;
        encoded_size += stream->block_size - tail;
    }
    if (encoded_size > INT_MAX - header_size - 1u) return not_possible;
    uint32_t riff_size = header_size + encoded_size + (encoded_size & 1u);
    uint8_t *riff = SDL_calloc(1, riff_size);
    if (!riff) return out_of_memory;
    memcpy(riff, "RIFF", 4);
    write_le32(riff + 4, riff_size - 8);
    memcpy(riff + 8, "WAVEfmt ", 8);
    write_le32(riff + 16, stream->format_size);
    memcpy(riff + 20, stream->format, stream->format_size);
    memcpy(riff + header_size - 8, "data", 4);
    write_le32(riff + header_size - 4, encoded_size);
    memcpy(riff + header_size, source, length);

    SDL_AudioSpec decoded_format;
    uint8_t *decoded;
    uint32_t decoded_size;
    SDL_RWops *sample = SDL_RWFromConstMem(riff, (int)riff_size);
    bool decoded_ok = sample && SDL_LoadWAV_RW(sample, 1, &decoded_format, &decoded, &decoded_size);
    SDL_free(riff);
    if (!decoded_ok) return not_possible;
    uint32_t samples = decoded_size / 2u;
    if (samples > real_samples) samples = real_samples;
    uint32_t size = samples * (stream->output_bits / 8u);
    uint32_t result = not_possible;
    if (decoded_format.format == AUDIO_S16LSB && decoded_format.channels == 1 &&
        decoded_format.freq == (int)stream->frequency && size <= capacity) {
        if (stream->output_bits == 8) {
            for (uint32_t i = 0; i < size; i++) target[i] = decoded[i * 2u + 1u] ^ 0x80u;
        } else {
            memcpy(target, decoded, size);
        }
        *written = size;
        result = 0;
    }
    SDL_FreeWAV(decoded);
    return result;
}

static void acm_convert(void) {
    Conversion *stream = get_stream(A32(0));
    uint32_t header = A32(1), flags = A32(2);
    if (!stream) RET(invalid_handle, 3);
    if (!valid_header(header) || (flags & ~0x34u)) RET(invalid_parameter, 3);
    if (!(MEM32(header + 4) & status_prepared)) RET(unprepared, 3);
    uint32_t available = MEM32(header + 16), capacity = MEM32(header + 32);
    uint32_t blocks = available / stream->block_size, maximum = capacity / output_bytes(stream);
    if (blocks > maximum) blocks = maximum;
    uint32_t read = blocks * stream->block_size, written = 0;
    /* The stock banks include final blocks containing fewer samples. An
     * aligned conversion only consumes complete blocks unless it is ending. */
    if (blocks < maximum && (!(flags & 4u) || (flags & 32u))) read = available;
    MEM32(header + 20) = 0;
    MEM32(header + 36) = 0;
    MEM32(header + 4) &= ~status_done;
    if (available && !read) RET(not_possible, 3);
    uint32_t result = read ? convert_blocks(stream, hle_ptr(MEM32(header + 12)), read,
                                           hle_ptr(MEM32(header + 28)), capacity, &written) : 0;
    if (result) RET(result, 3);
    MEM32(header + 20) = read;
    MEM32(header + 36) = written;
    MEM32(header + 4) |= status_done;
    RET(0, 3);
}

static const win32hle_shim petz2_audio[] = {
    {"acmMetrics", acm_metrics},
    {"acmFormatSuggest", acm_suggest_format},
    {"acmStreamOpen", acm_open},
    {"acmStreamClose", acm_close},
    {"acmStreamSize", acm_size},
    {"acmStreamPrepareHeader", acm_prepare},
    {"acmStreamUnprepareHeader", acm_unprepare},
    {"acmStreamConvert", acm_convert},
    {0, 0},
};

void petz2_register_audio(void) {
    SDL_SetHint(SDL_HINT_WAVE_TRUNCATION, "dropframe");
    win32hle_register(petz2_audio);
}
