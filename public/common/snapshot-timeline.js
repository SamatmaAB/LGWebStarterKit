export const PRESENTATION_DELAY_MS = 220;
const CAPACITY = 48;
const MAX_INTERPOLATION_GAP_MS = 350;

export class ServerClock {
  constructor() {
    this.probes = [];
    this.offset = undefined;
    this.lastRead = undefined;
  }

  observe(sent, received, serverTime) {
    if (![sent, received, serverTime].every(Number.isFinite) || received < sent) return;
    this.probes.push({ rtt: received - sent, offset: serverTime - (sent + received) / 2 });
    if (this.probes.length > 12) this.probes.shift();
    const fastest = this.probes.reduce((best, probe) => (probe.rtt < best.rtt ? probe : best));
    this.target = fastest.offset;
    if (this.offset === undefined) this.offset = this.target;
  }

  read(localTime) {
    if (this.offset === undefined) return undefined;
    const elapsed = Math.max(0, localTime - (this.lastRead ?? localTime));
    const correction = elapsed * 0.1;
    this.offset += Math.max(-correction, Math.min(correction, this.target - this.offset));
    this.lastRead = localTime;
    return localTime + this.offset;
  }
}

export class SnapshotBuffer {
  constructor({ delay = PRESENTATION_DELAY_MS } = {}) {
    this.delay = delay;
    this.frames = [];
    this.session = undefined;
    this.epoch = -1;
    this.target = -Infinity;
  }

  push(frame) {
    if (
      !frame ||
      typeof frame.session !== 'string' ||
      !Number.isSafeInteger(frame.epoch) ||
      !Number.isSafeInteger(frame.tick) ||
      !Number.isFinite(frame.time)
    )
      return false;

    // A different server session is accepted only after creating a new buffer on connect.
    if (this.session !== undefined && frame.session !== this.session) return false;
    this.session = frame.session;
    if (frame.epoch < this.epoch) return false;
    if (frame.epoch > this.epoch) {
      this.frames.length = 0;
      this.epoch = frame.epoch;
    }
    if (this.frames.some((existing) => existing.tick === frame.tick)) return false;

    const index = this.frames.findIndex((existing) => existing.time > frame.time);
    this.frames.splice(index === -1 ? this.frames.length : index, 0, frame);
    if (this.frames.length > CAPACITY) this.frames.shift();
    return true;
  }

  bracket(serverTime) {
    if (!Number.isFinite(serverTime)) return null;
    this.target = Math.max(this.target, serverTime - this.delay);
    // Keep the earlier frame for interpolation and discard frames already played.
    while (this.frames.length > 1 && this.frames[1].time <= this.target) this.frames.shift();
    const [left, right] = this.frames;
    if (!left || left.time > this.target) return null;
    const duration = right ? right.time - left.time : Infinity;
    const alpha =
      duration > 0 && duration <= MAX_INTERPOLATION_GAP_MS
        ? (this.target - left.time) / duration
        : 0;
    return {
      left,
      right,
      alpha,
      time: left.time + (alpha ? alpha * duration : 0),
      target: this.target
    };
  }
}
