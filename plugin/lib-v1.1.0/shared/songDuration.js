// Extracted from 1.2.33 server/shared/songIdentity.js
export function parseTrackDurationSec(track) {
  const rawMs = Number(track?.durationMs)
  if (Number.isFinite(rawMs) && rawMs > 0) return rawMs / 1000
  const raw = track?.duration ?? track?.interval ?? 0
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) {
    return raw > 10000 ? raw / 1000 : raw
  }
  const s = String(raw || '').trim()
  if (!s) return 0
  if (/^\d+(\.\d+)?$/.test(s)) {
    const n = Number(s)
    return n > 10000 ? n / 1000 : n
  }
  const parts = s.split(':').map((p) => Number(p))
  if (parts.some((n) => Number.isNaN(n))) return 0
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2]
  if (parts.length === 2) return parts[0] * 60 + parts[1]
  return 0
}
