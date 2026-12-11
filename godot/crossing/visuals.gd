extends RefCounted

const BACKDROP := preload("res://crossing/gorge.png")
const Batch := preload("res://crossing/mesh_batch.gd")

var _root: Node3D
var _tiles: Dictionary = {}
var _cube := BoxMesh.new()


static func paint(hex: String, unlit := false) -> StandardMaterial3D:
	var material := StandardMaterial3D.new()
	material.albedo_color = Color(hex)
	material.roughness = 0.87
	if unlit:
		material.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	return material


static func mesh(parent: Node3D, geometry: Mesh, surface: Material, position: Vector3) -> MeshInstance3D:
	var item := MeshInstance3D.new()
	item.mesh = geometry
	item.material_override = surface
	item.position = position
	parent.add_child(item)
	return item


static func box(parent: Node3D, size: Vector3, surface: Material, position: Vector3) -> MeshInstance3D:
	var geometry := BoxMesh.new()
	geometry.size = size
	return mesh(parent, geometry, surface, position)


static func faceted(sides: int, rings: int) -> SphereMesh:
	var geometry := SphereMesh.new()
	geometry.radial_segments = sides
	geometry.rings = rings
	return geometry


func _block(x: float, y: float, z: float, size: Vector3, color: String, turn := 0.0) -> void:
	if not _tiles.has(color):
		_tiles[color] = []
	var matrix := Basis(Vector3.UP, turn).scaled_local(size)
	_tiles[color].append(Transform3D(matrix, Vector3(x, y, z)))


func build(root: Node3D) -> Dictionary:
	_root = root
	var picture := QuadMesh.new()
	picture.size = Vector2(455, 151.7)
	var landscape := paint("#ffffff", true)
	landscape.albedo_texture = BACKDROP
	landscape.cull_mode = BaseMaterial3D.CULL_DISABLED
	mesh(root, picture, landscape, Vector3(0, -18, -72))

	var env := WorldEnvironment.new()
	env.environment = Environment.new()
	env.environment.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	env.environment.ambient_light_color = Color("#fff0e5")
	env.environment.ambient_light_energy = 0.64
	root.add_child(env)
	var sun := DirectionalLight3D.new()
	sun.light_color = Color("#ffc27f")
	sun.light_energy = 1.1
	sun.rotation_degrees = Vector3(-41, -29, 0)
	root.add_child(sun)
	var blue := DirectionalLight3D.new()
	blue.light_color = Color("#79a5c5")
	blue.light_energy = 0.36
	blue.rotation_degrees = Vector3(-29, 151, 0)
	root.add_child(blue)

	# Three built sections share one walkable deck and the same baseline.
	_block(-22, -0.58, 0.16, Vector3(33, 1.08, 8.15), "#434c49")
	_block(5.0, -0.52, 0.13, Vector3(21, 0.96, 7.0), "#4f564b")
	_block(24, -0.71, 0, Vector3(23, 1.40, 4.68), "#43494a")
	for i in range(73):
		var x := float(i) - 37.0
		var bridge := x >= 13.5
		for lane in range(-2 if bridge else -3, 3 if bridge else 4):
			var tones := ["#737a72", "#817e71", "#7b7c73", "#888677", "#6f776e"]
			var shade: String = tones[posmod(i * 11 + lane * 19, tones.size())]
			var z := float(lane) + (0.16 if i % 2 else 0.0)
			_block(x, -0.042, z, Vector3(0.968, 0.11, 0.955), shade)
		if bridge and i % 2 == 0:
			for side in [-1.0, 1.0]:
				_block(x, .32, side * 2.14, Vector3(1.97, .68 if side < 0 else .48, .37), "#68716e")
				_block(x, .71 if side < 0 else .51, side * 2.14, Vector3(1.96, .11, .49), "#a9a29a")
		if not bridge and i % 3 == 0:
			_block(x, -0.25, 3.9, Vector3(2.94, .37, .31), "#626c62")
			_block(x, -0.6, -3.6, Vector3(2.94, 1.15, .44), "#666f69")

	# Layered cliff shoulders, bridge piers, and the lower river.
	for x in [-32.0, -27.0, -15.0, 1.0, 9.0, 34.0]:
		_block(x, -8.4, -.85, Vector3(6.6, 14.9, 4.95), "#354844", x * .02)
	for x in [14.2, 22.7, 30.5]:
		_block(x, -6.5, .0, Vector3(1.55, 12, 3.8), "#47524f")
		for y in [-2.5, -5.0, -8.0]:
			_block(x, y, 0, Vector3(1.9, 0.38, 4.05), "#63746b")
	_block(16, -14.2, -6, Vector3(84, .35, 34), "#426f76", -.1)

	# Courtyard wall and repeated arrow-slit alcoves.
	for i in range(11):
		var x := -23.5 + i * 2.05
		_block(x, 1.53, -3.94, Vector3(1.99, 3.02, .8), "#626a61")
		_block(x, .23, -3.46, Vector3(1.99, .44, .22), "#85887c")
		_block(x, 1.79, -3.50, Vector3(.34, 1.13, .035), "#293534")
		_block(x, 2.45, -3.44, Vector3(.52, .17, .19), "#aaa092")
		_block(x, 3.12, -3.96, Vector3(2.03, .25, 1.04), "#a39e8b")
		_block(x, 3.36, -4.0, Vector3(.85, .35, .84), "#686d62")

	for x in [-24.5, -3.1, 29.5, 34.1]:
		var rear := -4.2 if x < 0 else -2.75
		_block(x, 2.58, rear, Vector3(2.4, 5.18, 2.25), "#727467")
		for y in [0.33, 1.17, 3.66, 4.94]:
			_block(x, y, rear, Vector3(2.53, .16, 2.41), "#8a8e7e")
		_block(x, 5.24, rear, Vector3(2.65, .31, 2.5), "#a8a293")
		for corner in [-.88, 0, .88]:
			_block(x + corner, 5.57, rear + .93, Vector3(.42, .52, .5), "#88897b")
		_block(x, 2.95, rear + 1.15, Vector3(.28, 1.14, .06), "#293534")

	for step in range(4):
		_block(1, .11 + step * .11, -2.85 - step * .16,
			Vector3(3.15 - step * .38, .22, 1.9 - step * .26), "#676d61")
	_block(1, 1.0, -3.22, Vector3(.69, 1.44, .86), "#8e8c7b")
	_block(1, 1.78, -3.22, Vector3(.94, .18, 1.07), "#c4ae81")
	_block(1, 2.12, -3.48, Vector3(.34, .74, .26), "#a5916a")

	# The far gate is a freestanding stone arch framing the view beyond the bridge.
	for side in [-1, 1]:
		_block(31.4 + side * 2.04, 1.79, -2.71, Vector3(.87, 3.55, .84), "#898573")
	for i in range(13):
		var a := PI * float(i) / 12.0
		var position := Vector3(31.4 + cos(a) * 2.04, 3.4 + sin(a) * 1.52, -2.71)
		var transform := Basis(Vector3.BACK, a - PI / 2.0).scaled_local(Vector3(.54, .79, .86))
		if not _tiles.has("#9b927a"):
			_tiles["#9b927a"] = []
		_tiles["#9b927a"].append(Transform3D(transform, position))

	for i in range(24):
		var x := -37.0 + float(i) * 1.9
		var z := -3.19 - 0.23 * sin(i * 2.8)
		_block(x, .13, z, Vector3(.19, .31, .32), "#758058", i * 0.49)
		_block(x + .21, .16, z + .19, Vector3(.12, .23, .17), "#8c9164", i * .73)

	for color in _tiles:
		var transforms: Array = _tiles[color]
		var batch := Batch.new(root, _cube, paint(color), AABB(Vector3(-55, -20, -30), Vector3(110, 36, 65)))
		batch.begin(transforms.size())
		for transform: Transform3D in transforms:
			batch.append(transform)
		batch.finish()
	_tiles.clear()

	var cliff := faceted(5, 2)
	var shale := paint("#4e625c")
	var basalt := paint("#3a4b48")
	for x in [-34.5, -31.2, -27.0, -22.4, -16.9, -11.8, -2.9, 2.0, 7.2, 10.2, 34.1]:
		var face := mesh(root, cliff, shale, Vector3(x, -4.45, 2.26))
		face.rotation = Vector3(.1, x * .31, sin(x) * .13)
		face.scale = Vector3(6.0, 8.6, 4.68)
		var foot := mesh(root, cliff, basalt, Vector3(x + 1.2, -8.69, 3.12))
		foot.rotation = Vector3(-.32, x * .17, .38)
		foot.scale = Vector3(5.0, 10.15, 4.0)

	var leaf := faceted(7, 3)
	var trunk := paint("#534037")
	for x in [-35.1, -31.4, -29.1, 3.7, 7.2, 10.4]:
		box(root, Vector3(.28, 2.54, .27), trunk, Vector3(x, 1.15, -3.96))
		for i in range(3):
			var canopy := mesh(root, leaf, paint(["#738765", "#525f49", "#87916b"][i]),
				Vector3(x + (i - 1) * .5, 2.48 + .28 * i, -4.0))
			canopy.scale = Vector3(2.5, 2.03, 1.65)

	var banners: Array[Node3D] = []
	for x in [-24.5, -3.1, 29.5, 34.1]:
		var z := -2.98 if x < 0 else -1.52
		box(root, Vector3(1.32, .083, .09), paint("#9c8461"), Vector3(x, 4.0, z))
		var flag := Node3D.new()
		flag.position = Vector3(x, 3.99, z)
		root.add_child(flag)
		box(flag, Vector3(.92, 1.68, .048), paint("#833f3d"), Vector3(0, -.86, 0))
		box(flag, Vector3(.075, 1.46, .05), paint("#d6a262"), Vector3(0, -.82, .025))
		box(flag, Vector3(.91, .085, .05), paint("#c99963"), Vector3(0, -1.59, .025))
		banners.append(flag)

	var lamps: Array[Node3D] = []
	for x in [-28.2, -19.1, -9.7, 1.0, 11.7, 18.7, 27.6, 33.0]:
		var z := -2.96 if x < 14.0 else -2.02
		box(root, Vector3(.17, 1.55, .17), paint("#484741"), Vector3(x, .77, z))
		box(root, Vector3(.31, .20, .31), paint("#856b54"), Vector3(x, 1.55, z))
		var flame := mesh(root, leaf, paint("#f4ac64", true), Vector3(x, 1.74, z))
		flame.scale = Vector3(.25, .47, .25)
		lamps.append(flame)
	var glow := OmniLight3D.new()
	glow.position = Vector3(1, 2.1, -2.86)
	glow.light_color = Color("#ffb270")
	glow.light_energy = .95
	glow.omni_range = 5.4
	root.add_child(glow)

	var gates: Array[Node3D] = []
	for x in [-2.45, 31.1]:
		var gate := Node3D.new()
		gate.position.x = x
		root.add_child(gate)
		var iron := paint("#6d6560")
		for z in range(-4, 5):
			box(gate, Vector3(.095, 2.85, .095), iron, Vector3(0, 1.5, float(z) * .45))
		for y in [.44, 1.54, 2.6]:
			box(gate, Vector3(.20, .10, 4.1), iron, Vector3(0, y, 0))
		gates.append(gate)

	return {"banners": banners, "lamps": lamps, "gates": gates}


static func tone(frequency: float, end_frequency: float, duration: float, roughness: float) -> AudioStreamWAV:
	const RATE := 22050
	var samples := PackedByteArray()
	var count := int(RATE * duration)
	samples.resize(count * 2)
	var angle := 0.0
	for i in range(count):
		var progress := float(i) / count
		angle += TAU * lerpf(frequency, end_frequency, progress) / RATE
		var grain := sin(float(i * 83 % 331)) * roughness
		var sample := (sin(angle) * .6 + sin(angle * 1.43) * .19 + grain) * pow(1.0 - progress, 2.4)
		samples.encode_s16(i * 2, roundi(sample * 18000.0))
	var stream := AudioStreamWAV.new()
	stream.format = AudioStreamWAV.FORMAT_16_BITS
	stream.mix_rate = RATE
	stream.data = samples
	return stream


static func wind() -> AudioStreamWAV:
	const RATE := 11025
	const COUNT := RATE * 5
	var samples := PackedByteArray()
	samples.resize(COUNT * 2)
	var filtered := 0.0
	for i in range(COUNT):
		var phase := float(i) / COUNT
		filtered = lerpf(filtered, sin(float(i * 329 % 997)), .08)
		var envelope := pow(sin(phase * PI), 2.0)
		var drone := (sin(phase * 89.0 * TAU) + .36 * sin(phase * 134.0 * TAU)) * .011
		samples.encode_s16(i * 2, roundi(32767.0 * (filtered * .17 * envelope + drone)))
	var stream := AudioStreamWAV.new()
	stream.format = AudioStreamWAV.FORMAT_16_BITS
	stream.mix_rate = RATE
	stream.data = samples
	stream.loop_mode = AudioStreamWAV.LOOP_FORWARD
	stream.loop_end = COUNT
	return stream
