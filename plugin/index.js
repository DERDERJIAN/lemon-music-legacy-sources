// The host cache-busts this entry only. Give imported modules versioned paths
// so that replacing 1.0.0 takes effect in the running server as well.
import * as music from './lib-v1.1.0/musicSdk.js'
import * as discover from './lib-v1.1.0/discoverSdk.js'
import { createCompat } from './lib-v1.1.0/compat.js'

export function activate(api) {
  if (api.pluginApiVersion !== 1 || typeof api.bindOnlineMedia !== 'function') {
    throw new Error('需要支持在线媒体接口的柠檬音乐插件宿主（API v1）')
  }
  if (!api.permissions.has('net')) throw new Error('在线搜索需要网络访问权限')

  // Each activation gets its own short-lived lookup caches. Source scripts,
  // download jobs, account permissions and storage paths stay with the host.
  const media = { ...music, ...discover, ...createCompat(music) }
  const capabilities = {
    onlineSearch: {
      searchMusic: media.searchMusic,
      searchAlbums: media.searchAlbums,
      searchArtists: media.searchArtists,
      searchPlaylists: media.searchPlaylists,
      fetchAlbum: media.fetchAlbum,
      fetchArtist: media.fetchArtist,
      fetchPlaylist: media.fetchPlaylist,
    },
    discover: { ...discover, fetchRecommendPlaylists: media.fetchRecommendPlaylists },
    playUrlResolve: {},
    onlineDownload: {},
    sourceManage: {},
    onlineSubsonic: {},
  }
  // Check ownership before touching the shared media binding.
  api.registerCapabilities({ apiVersion: 1, capabilities })
  api.bindOnlineMedia(media)
}

export function deactivate(ctx) {
  ctx.unbindOnlineMedia()
}
