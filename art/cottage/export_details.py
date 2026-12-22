"""Run from repo root with blender -b art/cottage/Interiors.blend -P art/cottage/export_details.py."""
import bpy
from collections import defaultdict
from pathlib import Path

# The game supplies the base geometry, animated parts and illustrated textures.
# Bake only the added details into each movable piece's own coordinate system.
library = bpy.data.scenes.new("Details")
groups = defaultdict(lambda: ([], [], [], []))
parts = {
    "01": {"Shell": "living", "shelf": "shelf", "rug": "rug", "sofa": "sofa",
           "tea": "oak", "left": "plant", "right": "lamp"},
    "02": {"Shell": "bedroom", "sofa": "bed", "tea": "cake", "right": "books"},
    "03": {"Shell": "study", "sofa": "desk", "tea": "radio"},
    "04": {"left": "pine"},
}


def base(o):
    return o.name.split(".")[0]


def part_for(tag, obj):
    name = base(obj)
    if " · " in name or name.endswith(" cord"):
        return
    if tag == "rug" and name not in ("Hand stitch", "Bound edge"):
        return
    if name in ("China rim", "Gilt trim", "Latte art", "Cream", "Cup band", "Cup blossom"):
        return "cups" if tag == "oak" else None
    parent = obj.parent
    while parent:
        if base(parent) in ("Landscape", "Fern", "Sunflowers"):
            return "plant" if tag == "plant" else None
        if base(parent) in ("Fireplace", "Dresser", "Easel"):
            return tag
        parent = parent.parent
    if tag in ("living", "study", "bedroom"):
        if name == "Gathered linen":
            return "curtains"
        return "walls" if tag == "living" else None
    return tag


for scene in list(bpy.data.scenes):
    if scene.name[:2] not in parts:
        continue
    bpy.context.window.scene = scene
    for obj in scene.objects:
        if obj.type == "CURVE":
            obj.data.bevel_resolution = 0
            obj.data.resolution_u = 2
    graph = bpy.context.evaluated_depsgraph_get()
    for collection in scene.collection.children:
        root = next((o for o in collection.objects if not o.parent), None)
        tag = parts[scene.name[:2]].get(base(root)) if root else None
        if not tag:
            continue
        if tag == "plant":
            root = next(o for o in collection.objects if base(o) == "Fern")
        inverse = root.matrix_world.inverted()
        for obj in collection.objects:
            if obj.type not in ("CURVE", "MESH"):
                continue
            key = part_for(tag, obj)
            if not key or (key == "curtains" and tag != "living"):
                continue
            ev = obj.evaluated_get(graph)
            mesh = ev.to_mesh()
            vertices, faces, smooth, colors = groups[key]
            offset = len(vertices)
            transform = inverse @ ev.matrix_world
            vertices.extend(transform @ v.co for v in mesh.vertices)
            faces.extend(tuple(offset + i for i in p.vertices) for p in mesh.polygons)
            smooth.extend(p.use_smooth for p in mesh.polygons)
            color = tuple(obj.active_material.diffuse_color)
            colors.extend(((1, 1, 1, 1) if key == "curtains" else color) * len(mesh.vertices))
            ev.to_mesh_clear()

bpy.context.window.scene = library
fabric = bpy.data.materials.new("Room finishes")
shader = fabric.node_tree.nodes.get("Principled BSDF")
shader.inputs["Base Color"].default_value = (1, 1, 1, 1)
shader.inputs["Roughness"].default_value = 0.8
for key, (vertices, faces, smooth, colors) in groups.items():
    mesh = bpy.data.meshes.new(key)
    mesh.from_pydata(vertices, [], faces)
    mesh.materials.append(fabric.copy() if key == "curtains" else fabric)
    mesh.polygons.foreach_set("use_smooth", smooth)
    attr = mesh.color_attributes.new(name="Color", type="BYTE_COLOR", domain="POINT")
    attr.data.foreach_set("color", colors)
    mesh.color_attributes.active_color = attr
    mesh.update()
    obj = bpy.data.objects.new("detail_" + key, mesh)
    library.collection.objects.link(obj)
    print(key, len(vertices))

bpy.context.view_layer.update()
target = Path(__file__).resolve().parents[2] / "public/cottage/details.glb"
bpy.ops.export_scene.gltf(filepath=str(target), use_active_scene=True, export_format="GLB",
                          export_animations=False, export_vertex_color="ACTIVE",
                          export_active_vertex_color_when_no_material=True)
