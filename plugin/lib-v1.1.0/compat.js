import { extractComparableArtistTokens } from './utils/artistMatch.js'
import { splitArtists } from './utils/artistTag.js'
import { toSimplified } from './shared/zhT2s.js'

// The legacy SDK only returns artist credits on tracks. Expose those credits
// without inventing platform IDs, artist photos or discography totals.
const TRACK_LIMIT = 30
const TTL = 5 * 60 * 1000
const text = value => String(value ?? '').trim()
const fold = value => toSimplified(text(value).normalize('NFKC')).toLowerCase().replace(/\s+/g, ' ')
const artistId = (source, name) => 'lm17.' + source + '.' + Buffer.from(name).toString('base64url')

function boundedCache(limit) {
  const items = new Map()
  return {
    get(key) {
      const entry = items.get(key)
      if (entry?.until > Date.now()) return entry.value
      items.delete(key)
    },
    set(key, value) {
      items.delete(key)
      items.set(key, { value, until: Date.now() + TTL })
      if (items.size > limit) items.delete(items.keys().next().value)
    },
  }
}

// A display name can be “周杰倫 (Jay Chou)”, “周杰伦” or simply “Jay Chou”.
// Use explicit aliases to connect those spellings, never a partial search hit.
function groupCredits(tracks, source, query, queryTokens) {
  const rows = []
  const aliasOwners = new Map()
  // The old SDK flattens '&' and '/' to ' / '. Keep a requested band name
  // such as AC/DC intact when the complete credit matches the query.
  const bandKey = s => fold(s).replace(/\s*[&/]\s*/g, '/')
  const band = /[&＆]|[^\s]\/[^\s]/.test(query) ? bandKey(query) : ''
  for (const track of tracks) {
    const songId = text(track?.songId || track?.songmid || track?.hash || track?.id)
    if (!songId || !text(track.name)) continue
    const credit = track.singer || track.artist
    const intact = band && typeof credit === 'string' && bandKey(credit) === band
    const names = intact ? [credit.trim().replace(/\s*\/\s*/g, '/')] : splitArtists(credit)
    for (const name of names) {
      if (!name || name.length > 128) continue
      const normalized = fold(name)
      const tokens = extractComparableArtistTokens(normalized)
      if (!tokens.length) continue
      if (intact) {
        rows.push({ name, primary: band, tokens: [band], track, songId })
        continue
      }
      const outer = normalized.replace(/\([^()]*\)/g, ' ').trim()
      const primary = extractComparableArtistTokens(outer)[0] || tokens[0]
      rows.push({ name, primary, tokens, track, songId })
      for (const alias of normalized.matchAll(/\(([^()]+)\)/g)) {
        for (const key of extractComparableArtistTokens(alias[1])) {
          if (key === primary) continue
          const prev = aliasOwners.get(key)
          // An alias shared by unrelated performers is not an identity.
          aliasOwners.set(key, prev === undefined || prev === primary ? primary : null)
        }
      }
    }
  }

  const artists = new Map()
  for (const { name, primary, tokens, track, songId } of rows) {
    const key = aliasOwners.get(primary) || primary
    if (!artists.has(key)) artists.set(key, { name, songs: new Map(), albums: new Set(), tokens: new Set() })
    const group = artists.get(key)
    if (primary === key && !group.tokens.has(key)) group.name = name
    for (const token of tokens) group.tokens.add(token)
    if (group.songs.has(songId)) continue
    group.songs.set(songId, track)
    const album = text(track.albumId || track.albumMid || track.album || track.albumName)
    if (album && album !== '0') group.albums.add(album)
  }

  const groups = []
  for (const { name, songs, albums, tokens } of artists.values()) {
    const exact = tokens.has(band) || queryTokens.some(t => tokens.has(t))
    if (!exact && ![...tokens].some(token => queryTokens.some(t => token.includes(t)))) continue
    groups.push({
      exact,
      info: {
        id: artistId(source, name), source, name, img: '', desc: '',
        albumCount: albums.size, songCount: songs.size,
      },
      list: [...songs.values()],
    })
  }
  return groups.sort((a, b) => Number(b.exact) - Number(a.exact) || b.list.length - a.list.length)
}

export function createCompat(sdk) {
  const queries = boundedCache(32)
  const details = boundedCache(128)
  const metadata = boundedCache(512)

  async function searchMusic(...args) {
    const result = await sdk.searchMusic(...args)
    if (args[1] === 'kg' && Array.isArray(result?.list)) {
      for (const row of result.list) {
        const name = text(row?.name)
        if (!name) continue
        const meta = {
          name, singer: text(row.singer), album: text(row.album || row.albumName),
          albumId: text(row.albumId), img: text(row.img || row.picUrl),
        }
        const hashes = [row.hash, row.songId, row.id]
        if (Array.isArray(row.types)) hashes.push(...row.types.map(type => type?.hash))
        for (const hash of hashes) {
          const id = text(hash).toLowerCase()
          if (id && id !== '0' && id !== name.toLowerCase()) metadata.set(id, meta)
        }
      }
    }
    return result
  }

  // The host already performs album lookup before this call and a search after a miss.
  async function kgResolveSongMeta(songId, albumId) {
    const meta = metadata.get(text(songId).toLowerCase())
    if (!meta || (text(albumId) && meta.albumId !== text(albumId))) return null
    return { ...meta }
  }

  async function credits(source, name) {
    if (!name || name.length > 128 || !Object.hasOwn(sdk.AVAILABLE_SOURCES, source)) return []
    const query = fold(name)
    const queryTokens = extractComparableArtistTokens(query)
    if (!queryTokens.length) return []
    const key = source + ':' + query
    const cached = queries.get(key)
    if (cached) return cached
    const result = await searchMusic(name, source, 1, TRACK_LIMIT)
    const tracks = Array.isArray(result?.list) ? result.list.slice(0, TRACK_LIMIT) : []
    const groups = groupCredits(tracks, source, name, queryTokens)
    if (groups.length) queries.set(key, groups)
    return groups
  }

  async function searchArtists(keyword, source, page = 1, limit = 30) {
    const groups = await credits(source, text(keyword))
    const size = Math.max(1, Math.min(100, Math.trunc(limit) || 30))
    const start = (Math.max(1, Math.trunc(page) || 1) - 1) * size
    const list = groups.slice(start, start + size).map(group => {
      // Reuse the actual search results even if the SDK cannot find the
      // credited display name when passed back as a new search keyword.
      details.set(group.info.id, group)
      return { ...group.info }
    })
    return { source, list, total: groups.length, allPage: Math.ceil(groups.length / size) }
  }

  async function fetchArtist(source, id) {
    const empty = { source, info: {}, list: [], total: 0 }
    const token = text(id)
    if (!token.startsWith('lm17.' + source + '.') || token.length > 600) return empty
    const name = Buffer.from(token.split('.')[2] || '', 'base64url').toString('utf8')
    if (!name || name.length > 128 || artistId(source, name) !== token) return empty
    let hit = details.get(token)
    if (!hit) {
      // On cold start a saved ID may include a display alias that is not
      // searchable as a complete string. Try the credited alias by itself.
      const alternate = name.match(/[（(]([^()（）]+)[）)]/)?.[1]?.trim() || toSimplified(name)
      for (const term of new Set([name, alternate])) {
        const groups = await credits(source, term)
        hit = groups.find(group => group.info.id === token || fold(group.info.name) === fold(name))
        if (!hit) {
          const matches = groups.filter(group => group.exact)
          if (matches.length === 1) hit = matches[0]
        }
        if (hit) break
      }
      if (!hit) return empty
      details.set(token, hit)
    }
    return { source, info: { ...hit.info, id: token }, list: structuredClone(hit.list), total: hit.list.length }
  }

  return { searchMusic, searchArtists, fetchArtist, kgResolveSongMeta }
}
