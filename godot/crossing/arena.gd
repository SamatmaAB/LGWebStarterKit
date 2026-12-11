extends Node3D

const RigCamera := preload("res://rig_camera.gd")
const Art := preload("res://crossing/visuals.gd")
const Fighter := preload("res://crossing/fighter.gd")
const Batch := preload("res://crossing/mesh_batch.gd")

var _page: JavaScriptObject
var _debug := false
var _map: Dictionary = {}
var _fighters: Dictionary = {}
var _effects: Dictionary = {}
var _sounds: Dictionary = {}
var _sparks: Batch
var _game_key := ""
var _event_cursor := 0

@onready var _camera: Camera3D = $Camera
@onready var _sound: AudioStreamPlayer = $Sound
@onready var _wind: AudioStreamPlayer = $Wind


func _ready() -> void:
	set_process(false)
	if not OS.has_feature("web"):
		return
	_page = JavaScriptBridge.get_interface("lastCrossing")
	if not _page:
		return
	var rig: Variant = JSON.parse_string(_page.ready())
	if not rig is Dictionary:
		return
	_debug = bool(_page.debug)
	if bool(_page.fitWindow):
		get_viewport().size_changed.connect(_fit_projection.bind(rig))
		_fit_projection(rig)
	else:
		RigCamera.configure(_camera, rig)
	RenderingServer.set_default_clear_color(Color("#62818c"))
	_camera_pose(-30)
	_map = Art.new().build($Fortress)
	_sparks = Batch.new($Effects, BoxMesh.new(), Art.paint("#ffd297", true),
		AABB(Vector3(-40, -4, -12), Vector3(80, 12, 24)))
	_sounds = {
		"light": Art.tone(330, 96, .15, .45), "heavy": Art.tone(230, 63, .25, .57),
		"dodge": Art.tone(220, 82, .20, .65), "warning": Art.tone(120, 111, .20, .04),
		"parry": Art.tone(720, 530, .29, .08), "hit": Art.tone(170, 80, .15, .46),
		"fall": Art.tone(149, 39, .37, .37), "hurt": Art.tone(103, 55, .25, .48),
		"shrine": Art.tone(433, 634, .85, .01)
	}
	_wind.stream = Art.wind()
	set_process(true)


func _fit_projection(rig: Dictionary) -> void:
	var size := get_viewport().get_visible_rect().size
	if size.x <= 0.0 or size.y <= 0.0:
		return
	RigCamera.configure(_camera, {
		"screenId": rig.screenId,
		"screenWidth": size.x,
		"screenHeight": size.y,
		"worldWidth": size.x * float(rig.screens),
		"worldHeight": size.y
	})


func _process(_delta: float) -> void:
	var encoded: String = _page.takeFrame()
	if encoded.is_empty():
		return
	var frame: Variant = JSON.parse_string(encoded)
	if not frame is Dictionary:
		return
	var key := "%s:%s" % [frame.session, frame.epoch]
	if _game_key != key:
		_game_key = key
		_event_cursor = 0
		_effects.clear()
	var sound_on: bool = _page.soundEnabled()
	if sound_on and not _wind.playing:
		_wind.play()
	elif not sound_on and _wind.playing:
		_wind.stop()
	_camera_pose(float(frame.camera.x))
	var time := float(frame.gameTick)
	_update_map(frame, time)
	_actor(frame.player, time)
	for enemy: Dictionary in frame.enemies:
		_actor(enemy, time)
	_particles(frame.events, float(frame.renderTick), sound_on)
	_page.didPresent(_projection() if _debug else "")


func _camera_pose(x: float) -> void:
	var target := Vector3(x, 1.40, -.02)
	_camera.position = target + Vector3(0, 6.6, 12.8)
	_camera.look_at(target)


func _actor(state: Dictionary, tick: float) -> void:
	var id := int(state.id)
	var model: Fighter = _fighters.get(id)
	if not model:
		model = Fighter.new()
		$Actors.add_child(model)
		model.build(state.kind)
		_fighters[id] = model
	model.pose(state, tick)


func _update_map(frame: Dictionary, tick: float) -> void:
	for flag: Node3D in _map.banners:
		flag.rotation.x = -.07 + sin(tick * .087 + flag.position.x) * .17
		flag.rotation.z = sin(tick * .075 + flag.position.x) * .044
	for flame: Node3D in _map.lamps:
		flame.scale.y = .47 + sin(tick * .82 + flame.position.x) * .1
		flame.rotation.z = sin(tick * .54 + flame.position.x) * .19
	_map.gates[0].position.y = smoothstep(0.0, 25.0, tick - float(frame.courtyardAt)) * 3.8 if frame.courtyard else 0.0
	_map.gates[1].position.y = smoothstep(0.0, 29.0, tick - float(frame.gateAt)) * 3.8 if frame.gate else 0.0


func _particles(events: Array, tick: float, sound_on: bool) -> void:
	for event: Dictionary in events:
		var id := int(event.id)
		if id <= _event_cursor:
			continue
		_event_cursor = id
		if tick - float(event.tick) > 12.0:
			continue
		if sound_on and _sounds.has(event.kind):
			_sound.stream = _sounds[event.kind]
			_sound.play()
		if event.kind in ["hit", "parry", "fall", "shrine", "hurt"]:
			_effects[id] = event
	_sparks.begin(_effects.size() * 10)
	for id in _effects.keys():
		var event: Dictionary = _effects[id]
		var age := clampf((tick - float(event.tick)) / 12, 0, 1)
		if age >= 1:
			_effects.erase(id)
			continue
		for spark in range(10):
			var a := float(id) + spark * 2.4
			var base := Vector3(event.x, 1.0, event.z)
			var offset := Vector3(cos(a) * age, sin(a * .71) * age + sin(age * PI) * .72, sin(a) * age * .65)
			var size := Basis.from_scale(Vector3(.13, .063, .063) * (1.3 - age))
			_sparks.append(Transform3D(size, base + offset))
	_sparks.finish()


func _projection() -> String:
	var size := get_viewport().get_visible_rect().size
	var points := {}
	for id in _fighters:
		var model: Node3D = _fighters[id]
		if model.visible:
			var p := _camera.unproject_position(model.global_position + Vector3.UP) / size
			points[id] = [p.x, p.y]
	return JSON.stringify(points)
