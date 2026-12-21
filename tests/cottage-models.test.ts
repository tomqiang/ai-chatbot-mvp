import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import type { Mesh, MeshStandardMaterial } from 'three'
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
