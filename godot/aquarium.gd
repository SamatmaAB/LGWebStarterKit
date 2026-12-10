extends Node3D

const RigCamera := preload("res://rig_camera.gd")
const SnapshotBridge := preload("res://snapshot_bridge.gd")
const BOX_DEPTH := 1000.0
const GRID_DIVISIONS := 20

var _world_size: Vector2
var _spheres: Dictionary = {}
var _sphere_mesh := SphereMesh.new()

@onready var _camera: Camera3D = $Camera3D
@onready var _entities: Node3D = $Entities


func _ready() -> void:
	var bridge: SnapshotBridge = $SnapshotBridge
	bridge.snapshot_received.connect(_apply_snapshot)
	var rig := bridge.start()
	if rig.is_empty():
		return
	_world_size = Vector2(rig.worldWidth, rig.worldHeight)
	RigCamera.configure(_camera, rig)
	RigCamera.apply_pose(_camera, _world_size.y, {"x": 0.0, "y": 0.0}, 2.5)
	_sphere_mesh.radius = 1.0
	_sphere_mesh.height = 2.0
	_sphere_mesh.radial_segments = 32
	_sphere_mesh.rings = 31
	_build_environment()


func _apply_snapshot(snapshot: Dictionary) -> void:
	var settings: Dictionary = snapshot.settings
	var seen := {}
	for object: Dictionary in snapshot.objects:
		var id := int(object.id)
		seen[id] = true
		var sphere: MeshInstance3D = _spheres.get(id)
		if sphere == null:
			sphere = MeshInstance3D.new()
			sphere.mesh = _sphere_mesh
			sphere.material_override = _unlit(Color.GREEN)
			_entities.add_child(sphere)
			_spheres[id] = sphere

		var material: StandardMaterial3D = sphere.material_override
		material.albedo_color = Color.from_string(
			str(object.get("color", settings.get("color", "#00ff00"))), Color.GREEN
		)
		sphere.scale = Vector3.ONE * float(object.radius)
		sphere.position = Vector3(
			float(object.x) - _world_size.x / 2.0,
			_world_size.y / 2.0 - float(object.y),
			float(object.z)
		)

	for id: int in _spheres.keys():
		if not seen.has(id):
			var sphere: MeshInstance3D = _spheres[id]
			_entities.remove_child(sphere)
			sphere.queue_free()
			_spheres.erase(id)

	var zoom := float(settings.get("cameraZoom", 2.5))
	if not is_finite(zoom) or zoom <= 0.0:
		zoom = 2.5
	RigCamera.apply_pose(_camera, _world_size.y, snapshot.camera, zoom)


func _build_environment() -> void:
	var water: MeshInstance3D = $Water
	var box := BoxMesh.new()
	box.size = Vector3(_world_size.x, _world_size.y, BOX_DEPTH)
	water.mesh = box
	var glass := _unlit(Color("#0088ff1a"))
	glass.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	glass.cull_mode = BaseMaterial3D.CULL_FRONT
	glass.depth_draw_mode = BaseMaterial3D.DEPTH_DRAW_DISABLED
	water.material_override = glass

	var lines := ImmediateMesh.new()
	var line_material := _unlit(Color.WHITE)
	line_material.vertex_color_use_as_albedo = true
	lines.surface_begin(Mesh.PRIMITIVE_LINES, line_material)

	# Like Three.js GridHelper, the reference grid is square and sits in the XY plane.
	var grid_half := _world_size.x / 2.0
	for i in range(GRID_DIVISIONS + 1):
		var p := lerpf(-grid_half, grid_half, float(i) / GRID_DIVISIONS)
		var color := Color("#444444") if i == GRID_DIVISIONS / 2 else Color("#222222")
		_add_line(lines, Vector3(-grid_half, p, 0), Vector3(grid_half, p, 0), color)
		_add_line(lines, Vector3(p, -grid_half, 0), Vector3(p, grid_half, 0), color)

	var half := box.size / 2.0
	var outline := Color("#00aaff")
	for x in [-half.x, half.x]:
		for y in [-half.y, half.y]:
			_add_line(lines, Vector3(x, y, -half.z), Vector3(x, y, half.z), outline)
	for z in [-half.z, half.z]:
		_add_line(lines, Vector3(-half.x, -half.y, z), Vector3(half.x, -half.y, z), outline)
		_add_line(lines, Vector3(-half.x, half.y, z), Vector3(half.x, half.y, z), outline)
		_add_line(lines, Vector3(-half.x, -half.y, z), Vector3(-half.x, half.y, z), outline)
		_add_line(lines, Vector3(half.x, -half.y, z), Vector3(half.x, half.y, z), outline)
	lines.surface_end()
	$Lines.mesh = lines


func _add_line(mesh: ImmediateMesh, start: Vector3, end: Vector3, color: Color) -> void:
	mesh.surface_set_color(color)
	mesh.surface_add_vertex(start)
	mesh.surface_set_color(color)
	mesh.surface_add_vertex(end)


func _unlit(color: Color) -> StandardMaterial3D:
	var material := StandardMaterial3D.new()
	material.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	material.albedo_color = color
	return material
