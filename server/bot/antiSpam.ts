import { configStore } from '../config/store.ts';

interface RateRecord {
  lastCommandAt: number;
  recentTimestamps: number[];
  warnedUntil: number;
}

class AntiSpamGuard {
  private records = new Map<string, RateRecord>();

  check(
    senderKey: string,
    commandCooldownSec: number,
    isOwner: boolean,
    limits?: { antiSpamCooldownSec?: number; antiSpamMaxPerMinute?: number }
  ): { allowed: boolean; waitSeconds?: number; notifyUser?: boolean } {
    if (isOwner) {
      return { allowed: true };
    }

    const fallbackConfig = configStore.getConfig();
    const now = Date.now();
    const cooldownBase = limits?.antiSpamCooldownSec ?? fallbackConfig.antiSpamCooldownSec;
    const effectiveCooldownMs =
      Math.max(cooldownBase, commandCooldownSec) * 1000;
    const maxPerMin = limits?.antiSpamMaxPerMinute ?? fallbackConfig.antiSpamMaxPerMinute;

    const record = this.records.get(senderKey) || {
      lastCommandAt: 0,
      recentTimestamps: [],
      warnedUntil: 0,
    };

    record.recentTimestamps = record.recentTimestamps.filter(
      (ts) => now - ts < 60_000
    );

    const sinceLast = now - record.lastCommandAt;
    if (effectiveCooldownMs > 0 && sinceLast < effectiveCooldownMs) {
      const waitSeconds = Math.ceil((effectiveCooldownMs - sinceLast) / 1000);
      const notifyUser = now > record.warnedUntil;
      if (notifyUser) {
        record.warnedUntil = now + 8_000;
      }
      this.records.set(senderKey, record);
      return { allowed: false, waitSeconds, notifyUser };
    }

    if (record.recentTimestamps.length >= maxPerMin) {
      const oldest = record.recentTimestamps[0] || now;
      const waitSeconds = Math.max(1, Math.ceil((60_000 - (now - oldest)) / 1000));
      const notifyUser = now > record.warnedUntil;
      if (notifyUser) {
        record.warnedUntil = now + 15_000;
      }
      this.records.set(senderKey, record);
      return { allowed: false, waitSeconds, notifyUser };
    }

    record.lastCommandAt = now;
    record.recentTimestamps.push(now);
    this.records.set(senderKey, record);
    return { allowed: true };
  }
}

export const antiSpamGuard = new AntiSpamGuard();
