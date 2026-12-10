extends RefCounted

const TEAL := Color("#5bffe5")
const AMBER := Color("#ffd07f")
const PINK := Color("#ff557e")
const BRUTE := Color("#ff8c58")
const HULL := Color("#245176")


static func material(color: Color) -> StandardMaterial3D:
	var result := StandardMaterial3D.new()
	result.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	result.albedo_color = color
	return result


static func mesh(parent: Node3D, geometry: Mesh, paint: StandardMaterial3D,
		position: Vector3 = Vector3.ZERO) -> MeshInstance3D:
	var instance := MeshInstance3D.new()
	instance.mesh = geometry
	instance.material_override = paint
	instance.position = position
	parent.add_child(instance)
	return instance


static func box(size: Vector3) -> BoxMesh:
	var geometry := BoxMesh.new()
	geometry.size = size
	return geometry


static func hull(top: float, bottom: float, height: float, sides: int) -> CylinderMesh:
	var geometry := CylinderMesh.new()
	geometry.top_radius = top
	geometry.bottom_radius = bottom
	geometry.height = height
	geometry.radial_segments = sides
	geometry.rings = 0
	return geometry


static func line(lines: ImmediateMesh, a: Vector3, b: Vector3, color: Color) -> void:
	lines.surface_set_color(color)
	lines.surface_add_vertex(a)
	lines.surface_set_color(color)
	lines.surface_add_vertex(b)


static func build_arena(root: Node3D, arena: Dictionary) -> void:
	var width := float(arena.width)
	var depth := float(arena.depth)
	var height := float(arena.height)
	var x := width / 2.0
	var z := depth / 2.0
	mesh(root, box(Vector3(width, 0.22, depth)), material(Color("#101d32")), Vector3(0, -0.16, 0))
	var lines := ImmediateMesh.new()
	var paint := material(Color.WHITE)
	paint.vertex_color_use_as_albedo = true
	lines.surface_begin(Mesh.PRIMITIVE_LINES, paint)
	for i in range(-floori(x / 2.0), floori(x / 2.0) + 1):
		var u := float(i) * 2.0
		line(lines, Vector3(u, 0, -z), Vector3(u, 0, z), Color("#365670"))
	for i in range(-floori(z / 2.0), floori(z / 2.0) + 1):
		var u := float(i) * 2.0
		line(lines, Vector3(-x, 0, u), Vector3(x, 0, u), Color("#365670"))
	for r in [2.4, 4.2]:
		for i in range(48):
			var a := TAU * i / 48.0
			var b := TAU * (i + 1) / 48.0
			line(lines, Vector3(cos(a) * r, 0.01, sin(a) * r),
				Vector3(cos(b) * r, 0.01, sin(b) * r), Color("#327d8c"))
	lines.surface_end()
	mesh(root, lines, paint)

	var side := box(Vector3(0.23, 0.28, depth))
	var end := box(Vector3(width, 0.28, 0.23))
	var rail := material(Color("#276186"))
	var corners := material(TEAL)
	for sign in [-1.0, 1.0]:
		mesh(root, side, rail, Vector3(sign * x, 0.1, 0))
		mesh(root, end, rail, Vector3(0, 0.1, sign * z))
		for side_sign in [-1.0, 1.0]:
			mesh(root, box(Vector3(0.7, 0.39, 0.7)), corners,
				Vector3(side_sign * x, 0.15, sign * z))
			mesh(root, box(Vector3(0.11, height, 0.11)), rail,
				Vector3(side_sign * x, height / 2.0, sign * z))
			mesh(root, box(Vector3(0.4, 0.4, 0.4)), corners,
				Vector3(side_sign * x, height, sign * z))

	var environment := Environment.new()
	environment.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	environment.ambient_light_color = Color("#99b4ff")
	environment.ambient_light_energy = 0.48
	var world := WorldEnvironment.new()
	world.environment = environment
	root.add_child(world)
	var key := DirectionalLight3D.new()
	key.rotation_degrees = Vector3(-58.0, -42.0, 0)
	key.light_color = Color("#ffd5ad")
	key.light_energy = 0.82
	root.add_child(key)
	var stone := StandardMaterial3D.new()
	stone.albedo_color = Color("#696d8b")
	stone.roughness = 0.92
	stone.shading_mode = BaseMaterial3D.SHADING_MODE_PER_VERTEX
	var rock_mesh := SphereMesh.new()
	rock_mesh.radius = 1.0
	rock_mesh.height = 2.0
	rock_mesh.radial_segments = 7
	rock_mesh.rings = 3
	for i in range(arena.rocks.size()):
		var rock: Dictionary = arena.rocks[i]
		var instance := mesh(root, rock_mesh, stone, Vector3(rock.x, rock.y, rock.z))
		instance.scale = Vector3.ONE * float(rock.radius)
		instance.rotation = Vector3(0.4 + i * 0.6, i * 1.45, i * 0.72)

	# Fixed decorative star positions sit below the play volume and have no collider.
	var stars := [
		Vector2(-0.71,-0.47), Vector2(-0.59,0.31), Vector2(-0.8,0.48), Vector2(-0.68,0.68),
		Vector2(0.67,-0.28), Vector2(0.57,-0.56), Vector2(0.7,0.42), Vector2(0.83,0.27),
		Vector2(-0.31,-0.6), Vector2(0.34,-0.63), Vector2(0.16,0.65), Vector2(-0.19,0.58)
	]
	var star := box(Vector3(0.16, 0.16, 0.16))
	var starlight := material(Color("#8ab8ff"))
	for spot: Vector2 in stars:
		mesh(root, star, starlight, Vector3(spot.x * width, -4.0, spot.y * depth))


static func tone(frequency: float, end_frequency: float, duration: float) -> AudioStreamWAV:
	const RATE := 22050
	var samples := PackedByteArray()
	samples.resize(int(RATE * duration))
	var angle := 0.0
	for i in range(samples.size()):
		var t := float(i) / samples.size()
		angle += TAU * lerpf(frequency, end_frequency, t) / RATE
		samples[i] = roundi(128.0 + sin(angle) * 92.0 * pow(1.0 - t, 2.0))
	var stream := AudioStreamWAV.new()
	stream.format = AudioStreamWAV.FORMAT_8_BITS
	stream.mix_rate = RATE
	stream.data = samples
	return stream
