// Extracted from 1.2.33 server/utils/crossPlatformMatch.js
import { splitArtists } from './artistTag.js'
import { isPlaceholderName } from './filenameParse.js'
import { toSimplified } from '../shared/zhT2s.js'

export function extractComparableArtistTokens(raw) {
  const text = String(raw || '').trim()
  if (!text || isPlaceholderName(text)) return []
  const tokens = new Set()
  const addToken = (piece) => {
    const clean = toSimplified(String(piece || ''))
      .toLowerCase()
      .replace(/[\s·・._\-–—'"`~!！?？,，。:：;；/／\\（）()【】[\]]+/g, '')
      .trim()
    if (clean && !isPlaceholderName(clean)) tokens.add(clean)
  }

  for (const part of splitArtists(text)) {
    const trimmed = String(part || '').trim()
    if (!trimmed || isPlaceholderName(trimmed)) continue
    // 提取括号内外别名，如 "周杰伦 (Jay Chou)" -> "周杰伦" + "jaychou"
    const parenRe = /[（(]([^（）()]+)[）)]/g
    let m
    while ((m = parenRe.exec(trimmed))) {
      addToken(m[1])
    }
    const outer = trimmed.replace(/[（(][^（）()]*[）)]/g, ' ').trim()
    addToken(outer)
    addToken(trimmed)
  }
  return [...tokens]
}

/** 判断两个歌手串是否一致（存在同名或高占比包含的歌手 token） */
export function isArtistConsistent(localArtist, candidateArtist) {
  const localTokens = extractComparableArtistTokens(localArtist)
  if (!localTokens.length) return true
  const candTokens = extractComparableArtistTokens(candidateArtist)
  if (!candTokens.length) return false

  for (const lt of localTokens) {
    for (const ct of candTokens) {
      if (lt === ct) return true
      if (lt.length >= 2 && ct.length >= 2 && (lt.includes(ct) || ct.includes(lt))) {
        const ratio = Math.min(lt.length, ct.length) / Math.max(lt.length, ct.length)
        if (ratio >= 0.5) return true
      }
    }
  }
  return false
}
