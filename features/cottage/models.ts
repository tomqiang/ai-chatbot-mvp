import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import type { Weather } from './art'

function dispose(group: T.Group) {
  const materials = new Set<T.Material>()
  group.traverse((o) => {
    if (!(o instanceof T.Mesh)) return
    o.geometry.dispose()
    for (const m of [o.material].flat()) materials.add(m)
  })
  materials.forEach((m) => m.dispose())
}

// The room owns only transforms. Each mounted canvas owns the shared GLB buffers.
export function models(refresh: () => void) {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
  const requested = new Set<string>()
  const loaded = new Map<string, T.Group>()
  let destroyed = false

  function get(name: string, partner?: string) {
    if (!requested.has(name)) {
      requested.add(name)
      loader.load(
        '/cottage/' + name + '.glb',
        ({ scene }) => {
          if (destroyed) return dispose(scene)
          scene.traverse((o) => {
            if (!(o instanceof T.Mesh)) return
            // Shadow maps are static between edits. Moving facial features must not leave marks.
            o.castShadow = !/\.(Eye|Cheek|Smile|Mouth|Tongue|Arc|Happy)\b/.test(o.userData.name)
            o.receiveShadow = name === 'details'
          })
          loaded.set(name, scene)
          if (!partner || loaded.has(partner)) refresh()
        },
        undefined,
        () => {
          // Keep the procedural version if a download fails or WebAssembly is unavailable.
          console.warn('Cottage model unavailable:', name)
        },
      )
    }
    return loaded.get(name)
  }

  return {
    room: () => get('details'),
    pair(weather: Weather) {
      const set = weather === 'snow' ? 'Winter' : 'Together'
      const bubu = get(set + '-Bubu', set + '-Yier')
      const yier = get(set + '-Yier', set + '-Bubu')
      return bubu && yier ? [bubu, yier] : undefined
    },
    dispose() {
      destroyed = true
      loaded.forEach(dispose)
      loaded.clear()
    },
  }
}
