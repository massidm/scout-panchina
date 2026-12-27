/* Taglio e unione delle clip nel browser (Mediabunny + WebCodecs).
   Il video si ricodifica, così il taglio cade sul fotogramma giusto; l'audio AAC si copia senza ricodifica. */
const CUT = (() => {
  const M = Mediabunny;
  async function open(file) {
    const input = new M.Input({ source: new M.BlobSource(file), formats: M.ALL_FORMATS });
    const video = await input.getPrimaryVideoTrack();
    if (!video) throw new Error('nessuna traccia video');
    if (!(await video.canDecode())) throw new Error(`Chrome non legge questo formato video (${video.codec || 'sconosciuto'})`);
    const audio = await input.getPrimaryAudioTrack();
    const stats = await video.computePacketStats(250);
    const duration = await video.computeDuration();
    return { file, input, video, audio: audio && audio.codec === 'aac' ? audio : null, duration,
      fps: stats.averagePacketRate, bitrate: stats.averageBitrate, codec: video.codec, w: video.displayWidth, h: video.displayHeight };
  }

  // clips: [{ src, start, end }] -> { buffer, seconds }. Tutti i montaggi escono con la misura del primo video.
  async function montage(clips, onClip) {
    clips = clips.filter(c => c.start < c.src.duration - 0.1);
    if (!clips.length) throw new Error('nessuna clip dentro la durata del video');
    const first = clips[0].src, W = first.w & ~1, H = first.h & ~1;
    const out = new M.Output({ format: new M.Mp4OutputFormat({ fastStart: 'in-memory' }), target: new M.BufferTarget() });
    const vs = new M.VideoSampleSource({ codec: 'avc', keyFrameInterval: 2, sizeChangeBehavior: 'contain',
      bitrate: Math.round(Math.min(8e6, Math.max(1.5e6, (Math.max(...clips.map(c => c.src.bitrate)) || 3e6) * 1.2))) });
    out.addVideoTrack(vs, { frameRate: Math.round(first.fps) || 25 });
    // l'audio resta solo se è uguale in tutte le partite del montaggio
    const srcs = [...new Set(clips.map(c => c.src))];
    const a0 = first.audio;
    const withAudio = a0 && srcs.every(s => s.audio && s.audio.sampleRate === a0.sampleRate && s.audio.numberOfChannels === a0.numberOfChannels);
    const as = withAudio ? new M.EncodedAudioPacketSource('aac') : null;
    if (as) out.addAudioTrack(as);
    await out.start();
    const aCfg = as ? { decoderConfig: await a0.getDecoderConfig() } : null;
    const vSink = new Map(srcs.map(s => [s, new M.VideoSampleSink(s.video)]));
    const aSink = new Map(srcs.map(s => [s, as && new M.EncodedPacketSink(s.audio)]));
    let at = 0, aAt = 0, aFirst = true, done = 0, seq = 0;
    try {
      for (const c of clips) {
        const end = Math.min(c.end, c.src.duration), frame = 1 / (c.src.fps || 25);
        let last = -1;
        for await (const s of vSink.get(c.src).samples(c.start, end)) {
          const rel = Math.max(0, s.timestamp - c.start);
          if (rel > last) { s.setTimestamp(at + rel); s.setDuration(frame); await vs.add(s); last = rel; }
          s.close();
        }
        const len = last < 0 ? 0 : last + frame;
        if (as && len) {
          // pacchetti in fila senza buchi: ogni clip parte dal pacchetto più vicino al suo inizio
          const sink = aSink.get(c.src); let p = await sink.getPacket(c.start + (aAt - at));
          while (p && aAt < at + len) {
            await as.add(p.clone({ timestamp: aAt, sequenceNumber: seq++ }), aFirst ? aCfg : undefined);
            aFirst = false; aAt += p.duration; p = await sink.getNextPacket(p);
          }
        }
        at += len; if (as && aAt < at) aAt = at;
        done++; if (onClip) onClip(done, clips.length);
      }
      await out.finalize();
    } catch (e) { await out.cancel().catch(() => {}); throw e; }
    return { buffer: out.target.buffer, seconds: at, clips: clips.length };
  }
  return { open, montage };
})();
