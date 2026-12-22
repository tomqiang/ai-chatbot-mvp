import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { Box3, Group, Texture, Vector3, type Mesh, type MeshStandardMaterial, type SkinnedMesh } from 'three'
import { friend } from '../features/cottage/friends'
import { theme } from '../features/cottage/themes'
import { toys } from '../features/cottage/toys'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'

async function load(name: string) {
  const data = await readFile('public/cottage/' + name + '.glb')
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
  const { scene } = await loader.parseAsync(Uint8Array.from(data).buffer, '')
  return scene
}

test('Blender details are addressable independently in the room editor', async () => {
  const library = await load('details')
  for (const name of [
    'living',
    'study',
    'bedroom',
    'walls',
    'curtains',
    'lamp',
    'plant',
    'books',
    'pine',
    'bed',
    'desk',
    'sofa',
    'shelf',
    'rug',
    'oak',
    'cake',
    'radio',
    'cups',
  ]) {
    const mesh = library.getObjectByName('detail_' + name) as Mesh
    assert.ok(mesh?.isMesh && mesh.geometry.hasAttribute('color'), name)
    assert.equal((mesh.material as MeshStandardMaterial).metalness, 0)
    assert.equal(mesh.parent, library)
  }
  const walls = library.getObjectByName('detail_walls') as Mesh
  const curtains = library.getObjectByName('detail_curtains') as Mesh
  assert.notEqual(curtains.material, walls.material)
})

test('both outfits preserve the head, face and two paws for interaction', async () => {
  for (const outfit of ['Together', 'Winter']) {
    for (const id of ['Bubu', 'Yier']) {
      const model = await load(outfit + '-' + id)
      const head = model.children[0].getObjectByName(id + 'Head')
      assert.equal(head?.userData.name, id + '.Head')
      assert.equal(head?.children.filter((o) => /\.(Eye|Arc)\./.test(o.userData.name)).length, 2)
      assert.equal(head?.parent?.children.filter((o) => /\.(Hug|Paw)\./.test(o.userData.name)).length, 2)
    }
  }
})

test('turning the face bends one continuous coat without moving its base', async () => {
  const kit = toys(new Texture())
  for (const outfit of ['Together', 'Winter']) {
    for (const id of ['Bubu', 'Yier']) {
      const model = await load(outfit + '-' + id)
      const { root, body, head } = friend(kit, new Group(), id === 'Yier', 'book', model)
      const skin = body.getObjectByName(id + 'Coat') as SkinnedMesh
      assert.ok(skin.isSkinnedMesh)
      const pos = skin.geometry.getAttribute('position')
      const weight = skin.geometry.getAttribute('skinWeight')
      head.rotation.set(-0.3, 0.7, 0.15)
      root.updateMatrixWorld(true)
      const v = new Vector3()
      let blended = 0
      for (let i = 0; i < pos.count; i++) {
        const w = weight.getY(i)
        if (w > 0 && w < 1) blended++
        if (pos.getY(i) > 0.9) assert.equal(w, 1)
        if (pos.getY(i) < 0.26) {
          skin.getVertexPosition(i, v)
          assert.ok(v.distanceTo(new Vector3().fromBufferAttribute(pos, i)) < 0.0001)
        }
      }
      assert.ok(blended > 100)
    }
  }
  kit.dispose()
})

test('reading poses keep both feet grounded and paws at the outer edges of the book', async () => {
  const kit = toys(new Texture())
  for (const outfit of ['Together', 'Winter']) {
    for (const id of ['Bubu', 'Yier']) {
      const model = await load(outfit + '-' + id)
      const { root, body, eyes } = friend(kit, new Group(), id === 'Yier', 'book', model)
      assert.equal(eyes.length, 2)
      root.updateMatrixWorld(true)
      for (const side of ['L', 'R']) {
        const foot = body.getObjectByName(id + (id === 'Yier' ? 'Boot' : 'Step') + side)!
        const floor = new Box3().setFromObject(foot, true).min.y - root.position.y
        assert.ok(Math.abs(floor) < 0.005, id + ' foot height ' + floor)
        const paw = (body.getObjectByName(id + 'Paw' + side) ?? body.getObjectByName(id + 'Hug' + side)) as Mesh
        const cover = body.getObjectByName('Cover.' + side) as Mesh
        const toCover = cover.matrixWorld.clone().invert().multiply(paw.matrixWorld)
        const points = paw.geometry.getAttribute('position')
        cover.geometry.computeBoundingBox()
        const bounds = cover.geometry.boundingBox!
        const v = new Vector3()
        let gap = Infinity
        for (let i = 0; i < points.count; i++) {
          v.fromBufferAttribute(points, i).applyMatrix4(toCover)
          gap = Math.min(gap, bounds.distanceToPoint(v))
          assert.ok(Math.abs(v.x) > 0.14 || v.z < bounds.min.z, id + ' paw crosses the cover')
        }
        assert.ok(gap < 0.01, id + ' grip gap ' + gap)
      }
    }
  }
  kit.dispose()
})

test('Yier has round dark ears on the easel, sofa and dresser', () => {
  const kit = toys(new Texture())
  for (const zone of ['living', 'bedroom', 'study'] as const) {
    const parent = new Group()
    theme(kit, zone, parent, parent, '#ffda85')
    const face = parent.getObjectByName('Yier portrait')!
    const ears = face.children.filter((part) => part.position.y > 0.4)
    assert.equal(ears.length, 2)
    for (const ear of ears) {
      assert.equal(ear.scale.y, ear.scale.x)
      assert.equal(((ear as Mesh).material as MeshStandardMaterial).color.getHexString(), '44231d')
    }
  }
  kit.dispose()
})
