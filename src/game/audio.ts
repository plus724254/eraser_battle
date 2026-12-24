import type { MaterialType } from '../core/types';

class SoundFX {
  private ctx: AudioContext | null = null;
  public muted = false;
  private lastCollisionAt = 0;

  public unlock(): void {
    if (this.muted) return;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  /**
   * 彈指「啪！」聲
   */
  public playFlickSnap(power: number): void {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx) return;

    const now = this.ctx.currentTime;
    const gainVal = 0.18 + Math.min(1, power) * 0.25;

    // 短促高通雜訊（手指彈擊空氣與指甲清脆聲）
    const bufSize = Math.floor(this.ctx.sampleRate * 0.045);
    const buf = this.ctx.createBuffer(1, bufSize, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < bufSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufSize * 0.24));
    }

    const noise = this.ctx.createBufferSource();
    noise.buffer = buf;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1600 + power * 900, now);
    filter.Q.setValueAtTime(1.8, now);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(gainVal, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.048);

    noise.connect(filter).connect(gain).connect(this.ctx.destination);
    noise.start(now);
  }

  /**
   * 依材質組合合成不同物理碰撞聲：鐵盒清脆、橡皮悶厚、塑膠喀搭、木頭叩聲
   */
  public playCollision(
    matA: MaterialType | 'desk',
    matB: MaterialType | 'desk',
    impactSpeed: number
  ): void {
    if (this.muted) return;
    const nowMs = performance.now();
    if (nowMs - this.lastCollisionAt < 45) return;
    this.lastCollisionAt = nowMs;

    this.unlock();
    if (!this.ctx) return;

    const now = this.ctx.currentTime;
    const intensity = Math.max(0.08, Math.min(1, impactSpeed / 10));

    if (matA === 'metal' || matB === 'metal') {
      // 鐵盒清脆金屬「鏘！」
      const freqs = [920, 1480, 2340];
      freqs.forEach((f, idx) => {
        const osc = this.ctx!.createOscillator();
        const gain = this.ctx!.createGain();
        osc.type = idx === 0 ? 'triangle' : 'sine';
        osc.frequency.setValueAtTime(f * (0.96 + Math.random() * 0.08), now);
        gain.gain.setValueAtTime((intensity * 0.18) / (idx + 1), now);
        gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.16 - idx * 0.03);
        osc.connect(gain).connect(this.ctx!.destination);
        osc.start(now);
        osc.stop(now + 0.18);
      });
    } else if (matA === 'rubber' && matB === 'rubber') {
      // 橡皮擦悶厚「噗咚」
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(165, now);
      osc.frequency.exponentialRampToValueAtTime(62, now + 0.09);
      gain.gain.setValueAtTime(intensity * 0.28, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
      osc.connect(gain).connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.11);
    } else if (matA === 'plastic' || matB === 'plastic') {
      // 筆芯盒／立可帶輕脆塑膠「喀搭」
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(580 + Math.random() * 140, now);
      osc.frequency.exponentialRampToValueAtTime(220, now + 0.06);
      gain.gain.setValueAtTime(intensity * 0.2, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
      osc.connect(gain).connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.07);
    } else {
      // 木頭課桌／直尺「叩」
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(290 + Math.random() * 60, now);
      osc.frequency.exponentialRampToValueAtTime(115, now + 0.075);
      gain.gain.setValueAtTime(intensity * 0.22, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
      osc.connect(gain).connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.09);
    }
  }

  public playEliminated(): void {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(130, now + 0.38);
    gain.gain.setValueAtTime(0.22, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.42);
    osc.connect(gain).connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.44);
  }

  public playVictory(): void {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    // 懷舊台灣校園下課鐘旋律片段（C5 - E5 - G5 - C6）
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, i) => {
      const osc = this.ctx!.createOscillator();
      const gain = this.ctx!.createGain();
      const t = now + i * 0.13;
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.18, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.45);
      osc.connect(gain).connect(this.ctx!.destination);
      osc.start(t);
      osc.stop(t + 0.46);
    });
  }
}

export const soundFX = new SoundFX();
