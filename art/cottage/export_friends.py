"""Export either pose from Blender in background mode, without saving changes to the source."""
import bpy
from pathlib import Path

source = Path(bpy.data.filepath)
out = source.parents[2] / "public/cottage"
for name in ("Bubu", "Yier"):
    root = bpy.data.objects[name + ".Root"]
    root.location = (0, 0, 0)
    root.rotation_euler.z = 0
    bpy.ops.object.select_all(action="DESELECT")
    for obj in [root, *root.children_recursive]:
        obj.select_set(True)
        if obj.type == "MESH":
            modifier = obj.modifiers.new("Web mesh", "DECIMATE")
            modifier.ratio = 0.33 if "Head" in obj.name or "Belly" in obj.name else 0.245
    bpy.context.view_layer.objects.active = root
    bpy.context.view_layer.update()
    bpy.ops.export_scene.gltf(
        filepath=str(out / f"{source.stem}-{name}.glb"), export_format="GLB",
        use_selection=True, export_yup=True, export_apply=True,
        export_animations=False, export_cameras=False, export_lights=False,
    )
