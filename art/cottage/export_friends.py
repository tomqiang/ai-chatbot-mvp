"""Export either pose from Blender in background mode, without saving changes to the source."""
import bpy
from pathlib import Path
import bmesh
from math import atan2, cos, sin, copysign


def continuous_coat(name):
    """Join the portrait's jaw to a rounded shoulder without a separate chin cap."""
    head = bpy.data.objects[name + ".Head"]
    belly = bpy.data.objects[name + ".Belly"]
    # Preserve the original face rings so the fitted cheeks still sit flush.
    unit = max(v.co.z for v in head.data.vertices) / 35
    head.rotation_euler = (0, 0, 0)
    head.scale.z *= 0.91
    head.scale.y *= 0.84
    head.location.z -= 0.05
    head_matrix = head.matrix_basis.copy()
    bm = bmesh.new()
    bm.from_mesh(head.data)
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.z < -24.1 * unit], context="VERTS")
    ring = sorted((v for v in bm.verts if v.is_boundary), key=lambda v: atan2(v.co.y, v.co.x))
    assert len(ring) >= 24
    angles = [atan2(v.co.y, v.co.x) for v in ring]
    bm.transform(head_matrix)
    # Radius changes gradually below the cheeks before flowing into the chest.
    chin = min(v.co.z for v in ring)
    profile = [
        (chin - 0.048, 29.3, 25.9), (chin - 0.093, 23.8, 20.8),
        (chin - 0.148, 21.5, 19.3), (chin - 0.201, 21.8, 19.9),
        (0.46, 23.0, 21.0), (0.335, 23.6, 21.6), (0.22, 22.6, 20.3),
        (0.154, 19.2, 18.1), (0.115, 13.1, 12.3), (0.109, 5.0, 5.0),
    ]
    def rounded(x):
        return copysign(abs(x) ** 0.93, x)
    for z, w, d in profile:
        lower = [bm.verts.new((unit*w*rounded(cos(a)), unit*d*rounded(sin(a)), z)) for a in angles]
        for i in range(len(ring)):
            bm.faces.new((ring[i-1], lower[i-1], lower[i], ring[i]))
        ring = lower
    bm.faces.new(ring[::-1])
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    assert all(e.is_manifold for e in bm.edges)
    for face in bm.faces:
        face.smooth = True
    bm.to_mesh(belly.data)
    bm.free()
    belly.data.update()
    belly.rotation_euler = (0, 0, 0)
    belly.location = (0, 0, 0)
    belly.name = name + ".Coat"
    # The empty face anchor lets the website's head bone move the features together.
    head.name = name + ".Source"
    anchor = bpy.data.objects.new(name + ".Head", None)
    head.users_collection[0].objects.link(anchor)
    anchor.parent = head.parent
    anchor.matrix_basis = head_matrix
    for child in list(head.children):
        child.parent = anchor
    bpy.data.objects.remove(head, do_unlink=True)


source = Path(bpy.data.filepath)
out = source.parents[2] / "public/cottage"
for name in ("Bubu", "Yier"):
    continuous_coat(name)
    root = bpy.data.objects[name + ".Root"]
    root.location = (0, 0, 0)
    root.rotation_euler.z = 0
    bpy.ops.object.select_all(action="DESELECT")
    for obj in [root, *root.children_recursive]:
        obj.select_set(True)
        if obj.type == "MESH":
            modifier = obj.modifiers.new("Web mesh", "DECIMATE")
            modifier.ratio = 0.33 if obj.name.endswith(".Coat") else 0.245
    bpy.context.view_layer.objects.active = root
    bpy.context.view_layer.update()
    bpy.ops.export_scene.gltf(
        filepath=str(out / f"{source.stem}-{name}.glb"), export_format="GLB",
        use_selection=True, export_yup=True, export_apply=True,
        export_animations=False, export_cameras=False, export_lights=False,
    )
