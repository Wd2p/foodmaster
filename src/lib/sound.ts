// Aviso sonoro curto (sem arquivo de áudio). O navegador só libera o som depois do primeiro toque na tela,
// por isso o AudioContext é criado uma vez e destravado em unlockSound(), chamado num clique.
let ctx: AudioContext | null = null;

export function unlockSound() {
  try {
    ctx ??= new AudioContext();
    if (ctx.state === "suspended") void ctx.resume();
  } catch { /* sem suporte a áudio */ }
}

export function chime(notes: number[] = [990, 1320], vibrate = false) {
  try {
    ctx ??= new AudioContext();
    if (ctx.state === "suspended") void ctx.resume();
    notes.forEach((f, i) => {
      const t = ctx!.currentTime + i * 0.18;
      const o = ctx!.createOscillator();
      const g = ctx!.createGain();
      o.connect(g); g.connect(ctx!.destination);
      o.frequency.value = f;
      g.gain.setValueAtTime(0.28, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.5);
      o.start(t); o.stop(t + 0.5);
    });
  } catch { /* navegador bloqueou o áudio até o primeiro toque */ }
  if (vibrate) try { navigator.vibrate?.([200, 100, 200]); } catch { /* sem vibração */ }
}
