export function createOddballzWaveOutput(context) {
    const playing = new Set();
    let nextStart = 0;

    function play(buffer, finish) {
        const source = context.createBufferSource();
        source.buffer = buffer;
        source.connect(context.destination);
        source.onended = () => {
            playing.delete(source);
            source.disconnect();
            finish();
        };
        const start = Math.max(nextStart, context.currentTime);
        source.start(start);
        playing.add(source);
        nextStart = start + buffer.duration;
    }

    return {
        onWaveOutput(pcm, rate, channels, bits) {
            const bytesPerSample = bits / 8;
            const frames = pcm.byteLength / (channels * bytesPerSample);
            if (context.state === 'closed' || !Number.isInteger(frames) || frames < 1) return false;
            const buffer = context.createBuffer(channels, frames, rate);
            const samples = new DataView(pcm.buffer, pcm.byteOffset, pcm.byteLength);
            for (let channel = 0; channel < channels; channel++) {
                const output = buffer.getChannelData(channel);
                for (let frame = 0; frame < frames; frame++) {
                    const index = (frame * channels + channel) * bytesPerSample;
                    output[frame] = bits === 8 ? (pcm[index] - 128) / 128 : samples.getInt16(index, true) / 32768;
                }
            }
            return new Promise(finish => play(buffer, finish));
        },

        onWaveControl(action) {
            if (action === 'pause') {
                void context.suspend().catch(() => {});
            } else if (action === 'resume') {
                void context.resume().catch(() => {});
            } else if (action === 'reset') {
                for (const source of playing) source.stop();
                nextStart = 0;
            }
        }
    };
}
