extends Node3D

const RigCamera := preload("res://rig_camera.gd")
const Visuals := preload("res://defenders/visuals.gd")
const MeshBatch := preload("res://defenders/mesh_batch.gd")
const EFFECT_TICKS := 9.0

var _page: JavaScriptObject
var _debug := false
var _rig_height: float
var _built := false
var _actors := {"players": {}, "enemies": {}}
var _shot_batches: Array[MeshBatch] = []
var _particle_batches: Dictionary = {}
var _shot_positions: Dictionary = {}
var _effects: Dictionary = {}
var _tones: Dictionary = {}
var _paint: Dictionary = {}
var _game_key := ""
var _event_cursor := 0

var _pod := Visuals.hull(0.4, 0.69, 0.46, 6)
var _drone := Visuals.hull(0.22, 0.96, 0.6, 5)
var _light := Visuals.box(Vector3(0.48, 0.16, 0.22))
var _wing := Visuals.box(Vector3(0.54, 0.24, 1.65))
var _bolt := Visuals.box(Vector3(0.9, 0.16, 0.2))
var _spark := Visuals.box(Vector3(0.19, 0.19, 0.19))
var _trail := Visuals.box(Vector3(0.93, 0.14, 0.16))
var _sight := Visuals.box(Vector3(0.43, 0.07, 0.07))

@onready var _camera: Camera3D = $Camera
@onready var _actor_root: Node3D = $Actors
@onready var _effect_root: Node3D = $Effects
@onready var _sound: AudioStreamPlayer = $Sound


func _ready() -> void:
	set_process(false)
	if not OS.has_feature("web"):
		return
	_page = JavaScriptBridge.get_interface("galaxyDefenders")
	if not _page:
		push_error("Galaxy Defenders needs the browser display shell.")
		return
	var rig: Variant = JSON.parse_string(_page.ready())
	if not rig is Dictionary:
		return
	_debug = bool(_page.debug)
	RigCamera.configure(_camera, rig)
	RenderingServer.set_default_clear_color(Color("#080e19"))
	for color in [Visuals.TEAL, Visuals.AMBER, Visuals.PINK, Visuals.BRUTE, Visuals.HULL, Color("#58677a"), Color("#60b5d0")]:
		_paint[color] = Visuals.material(color)
	_tones = {
		"fire": Visuals.tone(660, 210, 0.09),
		"hit": Visuals.tone(260, 390, 0.10),
		"burst": Visuals.tone(240, 55, 0.19),
		"damage": Visuals.tone(150, 80, 0.15)
	}
	set_process(true)


func _process(_delta: float) -> void:
	var encoded: String = _page.takeFrame()
	if encoded.is_empty():
		return
	var frame: Variant = JSON.parse_string(encoded)
	if not frame is Dictionary:
		return
	if not _built:
		_rig_height = float(frame.arena.depth)
		Visuals.build_arena($Arena, frame.arena)
		_create_batches(frame.arena)
		_built = true
	var key := "%s:%s" % [frame.session, frame.epoch]
	if _game_key != key:
		_game_key = key
		_event_cursor = 0
		for group: Dictionary in _actors.values():
			_clear(group)
		_effects.clear()

	_pose(frame.camera)
	for kind: String in _actors.keys():
		_reconcile(kind, frame[kind], float(frame.gameTime) / 1000.0)
	_draw_shots(frame.shots)
	_show_events(frame.events, float(frame.renderTick))
	_page.didPresent(_projection() if _debug else "")


func _projection() -> String:
	var viewport_size := get_viewport().get_visible_rect().size
	var points := {}
	for kind: String in _actors:
		var projected := {}
		for id in _actors[kind]:
			var position: Vector3 = _actors[kind][id].global_position
			var pixel := _camera.unproject_position(position) / viewport_size
			projected[id] = [pixel.x, pixel.y]
		points[kind] = projected
	var shots := {}
	for id in _shot_positions:
		var pixel := _camera.unproject_position(_shot_positions[id]) / viewport_size
		shots[id] = [pixel.x, pixel.y]
	points["shots"] = shots
	return JSON.stringify(points)


func _pose(value: Dictionary) -> void:
	var distance := 1.76 * _rig_height / (2.0 * tan(deg_to_rad(RigCamera.FOV / 2.0)))
	var target := Vector3(float(value.x), float(value.y), float(value.z))
	_camera.position = target + Vector3(0, 0.84, 0.54).normalized() * distance * float(value.zoom)
	_camera.look_at(target)


func _reconcile(kind: String, actors: Array, time: float) -> void:
	var nodes: Dictionary = _actors[kind]
	var present := {}
	for actor: Dictionary in actors:
		var id := int(actor.id)
		present[id] = true
		var root: Node3D = nodes.get(id)
		if not root:
			root = _make_actor(kind, actor)
			nodes[id] = root

		var y := float(actor.y)
		if kind == "players":
			y += 0.06 * sin(time * 7.0 + id)
			var canopy: MeshInstance3D = root.get_child(2)
			var color := _pilot_color(id) if actor.hp > 0 else Color("#58677a")
			canopy.material_override = _paint[color]
			for index in [5, 6]:
				var trail: MeshInstance3D = root.get_child(index)
				trail.visible = actor.hp > 0
				trail.scale.x = (2.6 if actor.boosting else 0.72) + 0.16 * sin(time * 25.0 + index)
				trail.position.x = -0.65 - trail.scale.x * 0.4
			root.get_child(7).visible = actor.hp > 0
		elif kind == "enemies":
			y += 0.09 * sin(time * 9.0 + id)
		root.position = Vector3(float(actor.x), y, float(actor.z))
		root.rotation = Vector3(0, -float(actor.yaw), float(actor.pitch))

	for id in nodes.keys():
		if not present.has(id):
			_remove(nodes[id])
			nodes.erase(id)


func _pilot_color(slot: int) -> Color:
	return Visuals.TEAL if slot == 1 else Visuals.AMBER


func _make_actor(kind: String, actor: Dictionary) -> Node3D:
	var root := Node3D.new()
	_actor_root.add_child(root)
	match kind:
		"players":
			var paint: StandardMaterial3D = _paint[_pilot_color(int(actor.id))]
			Visuals.mesh(root, _wing, _paint[Visuals.HULL])
			Visuals.mesh(root, _pod, _paint[Visuals.HULL])
			Visuals.mesh(root, _light, paint, Vector3(0.22, 0.24, 0.0))
			Visuals.mesh(root, _light, paint, Vector3(-0.18, 0.08, -0.62))
			Visuals.mesh(root, _light, paint, Vector3(-0.18, 0.08, 0.62))
			Visuals.mesh(root, _trail, paint, Vector3(-0.92, 0, -0.51))
			Visuals.mesh(root, _trail, paint, Vector3(-0.92, 0, 0.51))
			Visuals.mesh(root, _sight, _paint[Color("#60b5d0")], Vector3(2.25, 0, 0))
		"enemies":
			var brute := float(actor.radius) > 0.6
			var size := float(actor.radius)
			Visuals.mesh(root, _drone, _paint[Visuals.BRUTE if brute else Visuals.PINK])
			Visuals.mesh(root, _light, _paint[Visuals.HULL], Vector3(0.2, 0.31, 0))
			root.scale = Vector3(size, size, size)
	return root


func _create_batches(arena: Dictionary) -> void:
	var half := Vector3(float(arena.width), 0, float(arena.depth)) / 2.0
	var padding := Vector3.ONE * 4.0
	var bounds := AABB(-half - padding, 2.0 * (half + padding) + Vector3.UP * float(arena.height))
	for color in [Visuals.TEAL, Visuals.AMBER]:
		_shot_batches.append(MeshBatch.new(_actor_root, _bolt, _paint[color], bounds))
	for color in [Visuals.TEAL, Visuals.AMBER, Visuals.BRUTE]:
		_particle_batches[color] = MeshBatch.new(_effect_root, _spark, _paint[color], bounds)


func _draw_shots(shots: Array) -> void:
	_shot_positions.clear()
	for batch in _shot_batches:
		batch.begin(shots.size())
	for shot: Dictionary in shots:
		var position := Vector3(float(shot.x), float(shot.y), float(shot.z))
		var orientation := Basis.from_euler(Vector3(0, -float(shot.yaw), float(shot.pitch)))
		_shot_batches[int(shot.owner) - 1].append(Transform3D(orientation, position))
		if _debug:
			_shot_positions[int(shot.id)] = position
	for batch in _shot_batches:
		batch.finish()


func _show_events(events: Array, render_tick: float) -> void:
	for effect: Dictionary in events:
		var id := int(effect.id)
		if id <= _event_cursor:
			continue
		_event_cursor = id
		if render_tick - float(effect.tick) >= EFFECT_TICKS:
			continue
		var color := _pilot_color(int(effect.actor)) if effect.kind == "fire" else Visuals.BRUTE
		_effects[id] = {
			"position": Vector3(float(effect.x), float(effect.y), float(effect.z)),
			"tick": float(effect.tick), "burst": effect.kind == "burst", "color": color
		}
		if _tones.has(effect.kind) and _page.soundEnabled():
			_sound.stream = _tones[effect.kind]
			_sound.play()

	for batch: MeshBatch in _particle_batches.values():
		batch.begin(_effects.size() * 9)
	for id in _effects.keys():
		var effect: Dictionary = _effects[id]
		var age := clampf((render_tick - float(effect.tick)) / EFFECT_TICKS, 0, 1)
		if age >= 1:
			_effects.erase(id)
			continue
		var batch: MeshBatch = _particle_batches[effect.color]
		var distance := age * (2.2 if effect.burst else 0.85)
		var size := Basis.from_scale(Vector3.ONE * (1.0 - age * 0.7))
		for i in range(9 if effect.burst else 4):
			var angle := float(id) + i * 2.4
			var offset := Vector3(cos(angle), sin(angle * 2.1) * 0.7, sin(angle)) * distance
			batch.append(Transform3D(size, effect.position + offset))
	for batch: MeshBatch in _particle_batches.values():
		batch.finish()


func _remove(node: Node) -> void:
	node.get_parent().remove_child(node)
	node.queue_free()


func _clear(nodes: Dictionary) -> void:
	for node: Node in nodes.values():
		_remove(node)
	nodes.clear()
