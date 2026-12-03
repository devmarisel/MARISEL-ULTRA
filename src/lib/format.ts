export function formatUptime(isoStart: string | null, nowMs: number): string {
  if (!isoStart) return '00:00:00';
  const start = new Date(isoStart).getTime();
  if (!Number.isFinite(start)) return '00:00:00';
  const diffSec = Math.max(0, Math.floor((nowMs - start) / 1000));
  const days = Math.floor(diffSec / 86400);
  const hours = Math.floor((diffSec % 86400) / 3600);
  const mins = Math.floor((diffSec % 3600) / 60);
  const secs = diffSec % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (days > 0) {
    return `${days}d ${pad(hours)}:${pad(mins)}:${pad(secs)}`;
  }
  return `${pad(hours)}:${pad(mins)}:${pad(secs)}`;
}

export function formatDuration(ms: number): string {
  if (ms < 1000) return `${ms}ms`;
  const sec = (ms / 1000).toFixed(1);
  return `${sec}s`;
}

export function formatLogTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '--:--:--';
  return date.toLocaleTimeString([], {
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export function formatPhoneDisplay(phone: string | null | undefined): string {
  if (!phone) return 'Not linked';
  const clean = phone.replace(/\D/g, '');
  return clean ? `+${clean}` : 'Not linked';
}

export function getStatusLabel(status: string): string {
  switch (status) {
    case 'connected':
      return 'Connected';
    case 'connecting':
      return 'Connecting';
    case 'pairing_required':
      return 'Pairing Required';
    case 'reconnecting':
      return 'Reconnecting';
    default:
      return 'Disconnected';
  }
}
