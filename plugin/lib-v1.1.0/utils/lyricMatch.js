// Extracted from 1.2.33 server/utils/trackMeta.js
import { scoreMatch } from './filenameParse.js'

export function isAcceptableLyricHit(hit, expected = {}) {
  if (!hit) return false
  const title = String(expected.title || expected.name || '').trim()
  const artist = String(expected.artist || expected.singer || '').trim()
  if (!title) return false
  const score = scoreMatch(hit, {
    title,
    artist,
    keyword: [artist, title].filter(Boolean).join(' '),
  })
  if (score < 3) return false
  if (!artist) return true
  const singer = String(hit.singer || '').toLowerCase()
  const a = artist.toLowerCase()
  if (!singer) return score >= 5
  const artistMain = a.split(/[/|,，、;；\s]+/).filter(Boolean)[0] || a
  const singerMain = singer.split(/[/|,，、;；\s]+/).filter(Boolean)[0] || singer
  const artistOk = singer.includes(artistMain)
    || a.includes(singerMain)
    || singerMain.includes(artistMain)
    || artistMain.includes(singerMain)
  return artistOk || score >= 8
}

export function pickLyricSongId(source, songId, extra = {}) {
  switch (source) {
    case 'tx':
      return extra.songmid || extra.strMediaMid || songId || ''
    case 'kg':
      return extra.hash || songId || ''
    case 'mg':
      return extra.copyrightId || songId || ''
    case 'kw':
      return extra.musicId || extra.rid || extra.dcTargetId || songId || ''
    case 'wy':
      return songId || extra.songId || extra.songmid || ''
    default:
      return songId || ''
  }
}
