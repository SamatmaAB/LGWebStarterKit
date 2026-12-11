extends Node3D

const Art := preload("res://crossing/visuals.gd")
const ATTACKS := {
	"light": [6.0, 15.0, 2.55], "heavy": [12.0, 26.0, 3.0],
	"rush": [13.0, 25.0, 2.3], "guard": [16.0, 28.0, 2.3],
	"sweep": [24.0, 42.0, 4.25], "lunge": [18.0, 32.0, 3.4]
}

var _body: Node3D
var _legs: Array[Node3D] = []
var _arm: Node3D
var _left_arm: Node3D
var _cape: Node3D
var _signal: MeshInstance3D
var _signal_paint: StandardMaterial3D
var _shadow: MeshInstance3D
var _hp_fill: MeshInstance3D
var _player: bool


func build(kind: String) -> void:
	_player = kind == "player"
	var main := Art.paint({"player":"#18373e", "scout":"#753d35", "shield":"#52555e", "captain":"#643631"}[kind])
	var lining := Art.paint({"player":"#79aaa4", "scout":"#b97060", "shield":"#a3a397", "captain":"#be975b"}[kind])
	var steel := Art.paint("#bacbc9")
	var dark := Art.paint("#333e40")
	var hide := Art.paint("#52382e")
	var size := 1.26 if kind == "captain" else 1.0
	_shadow = Art.mesh(self, Art.faceted(14, 2), Art.paint("#3b4743", true), Vector3(0, .035, 0))
	_shadow.scale = Vector3(.93 * size, .025, .58 * size)
	_body = Node3D.new()
	_body.scale = Vector3.ONE * size
	add_child(_body)

	for side in [-1, 1]:
		var leg := _pivot(_body, Vector3(side * .17, .79, 0))
		Art.box(leg, Vector3(.25, .36, .26), hide, Vector3(0, -.18, 0))
		Art.box(leg, Vector3(.25, .29, .27), dark, Vector3(0, -.47, .018))
		Art.box(leg, Vector3(.28, .14, .36), dark, Vector3(0, -.64, .045))
		_legs.append(leg)
	var chest := Art.mesh(_body, Art.faceted(6, 2), main, Vector3(0, 1.17, 0))
	chest.scale = Vector3(.78, .82, .53)
	Art.box(_body, Vector3(.59, .11, .49), hide, Vector3(0, .87, 0))
	Art.box(_body, Vector3(.17, .105, .05), lining, Vector3(0, .87, .255))
	var helm := Art.mesh(_body, Art.faceted(7, 3), dark, Vector3(0, 1.83, .008))
	helm.scale = Vector3(.54, .54, .51)
	Art.box(_body, Vector3(.39, .17, .14), steel, Vector3(0, 1.78, .207))
	Art.box(_body, Vector3(.27, .036, .014), dark, Vector3(0, 1.83, .284))
	if kind == "captain":
		Art.box(_body, Vector3(.115, .29, .4), lining, Vector3(0, 2.05, -.04))

	_left_arm = _pivot(_body, Vector3(-.40, 1.45, 0))
	_arm = _pivot(_body, Vector3(.40, 1.45, 0))
	for arm in [_left_arm, _arm]:
		var pad := Art.mesh(arm, Art.faceted(6, 2), lining, Vector3.ZERO)
		pad.scale = Vector3(.37, .31, .43)
		Art.box(arm, Vector3(.22, .49, .24), main, Vector3(0, -.26, 0))
		Art.box(arm, Vector3(.21, .17, .22), hide, Vector3(0, -.55, .024))
	Art.box(_arm, Vector3(.38, .075, .09), lining, Vector3(0, -.55, .147))
	Art.box(_arm, Vector3(.112, .10, 1.19 if kind == "captain" else .94), steel, Vector3(0, -.55, .71))
	Art.box(_arm, Vector3(.032, .042, .85), Art.paint("#fff3c7", true), Vector3(0, -.50, .71))
	if kind in ["shield", "captain"]:
		var shield := Art.mesh(_left_arm, Art.faceted(7, 2), main, Vector3(-.04, -.33, .20))
		shield.scale = Vector3(.65, .94, .20)
		var crest := Art.mesh(_left_arm, Art.faceted(6, 2), lining, Vector3(-.04, -.20, .30))
		crest.scale = Vector3(.20, .18, .09)

	_cape = _pivot(_body, Vector3(0, 1.52, -.245))
	var cloak := Art.box(_cape, Vector3(.61 if _player else .53, .72, .055), lining, Vector3(0, -.36, -.025))
	cloak.rotation.x = .12
	Art.box(_cape, Vector3(.6 if _player else .51, .057, .065), main, Vector3(0, -.68, -.074))
	_signal_paint = Art.paint("#f3a45c", true)
	_signal_paint.cull_mode = BaseMaterial3D.CULL_DISABLED
	_signal_paint.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	_signal = Art.mesh(self, _arc(), _signal_paint, Vector3(0, .067, 0))
	_signal.visible = false

	var health := _pivot(self, Vector3(0, 2.26 * size, 0))
	var plate := Art.box(health, Vector3(.89, .067, .055), Art.paint("#322a28", true), Vector3.ZERO)
	_hp_fill = Art.box(health, Vector3(.83, .051, .06), Art.paint("#d59767", true), Vector3(0, 0, .01))
	plate.visible = not _player
	_hp_fill.visible = not _player


func pose(state: Dictionary, tick: float) -> void:
	position = Vector3(float(state.x), 0, float(state.z))
	visible = _player or state.hp > 0
	if not visible:
		return
	var age := maxf(0, tick - float(state.since))
	var facing := float(state.facing)
	var action: String = state.action
	var is_moving: bool = state.moving
	var cycle := sin(tick * .34) if is_moving else sin(tick * .064) * .06
	_body.rotation = Vector3(0, facing * 1.04, 0)
	_body.position.y = .039 * absf(cycle)
	_legs[0].rotation.x = cycle * .66
	_legs[1].rotation.x = -cycle * .66
	_arm.rotation = Vector3(-.10 + cycle * .23, 0, -.18)
	_left_arm.rotation = Vector3(.16 - cycle * .24, 0, .17)
	_cape.rotation.x = -.18 - absf(cycle) * .42 + sin(tick * .21) * .11
	_signal.visible = false

	if ATTACKS.has(action):
		var move: Array = ATTACKS[action]
		var impact := float(move[0])
		var duration := float(move[1])
		var charge := smoothstep(0.0, impact, age)
		var follow := smoothstep(impact, duration, age)
		_arm.rotation = Vector3(-1.75 * charge + 1.46 * follow, -1.14 * charge + 2.8 * follow, -.48)
		_body.rotation.y += facing * (.38 * charge - .86 * follow)
		_signal.visible = not _player and age < impact
		if action == "heavy" or action == "light":
			_signal.visible = age >= impact and age < impact + 3
		_signal.scale = Vector3(float(move[2]), 1.0, float(move[2]))
		_signal.rotation.y = 0.0 if facing > 0 else PI
		_signal_paint.albedo_color = Color(1.0, .55 if not _player else .83, .26 if not _player else .53, .32 + charge * .51)
	elif action == "block":
		_arm.rotation = Vector3(-.76, -.56, -.68)
		_left_arm.rotation.x = -.94
	elif action == "dodge":
		var fraction := clampf(age / 13.0, 0, 1)
		_body.rotation.z = -facing * sin(fraction * PI) * .83
		_body.position.y = -sin(fraction * PI) * .45
	elif action == "hurt":
		_body.rotation.z = facing * .17
	elif action == "dead":
		_body.rotation.z = facing * 1.3
		_body.position.y = .29

	var ratio := float(state.hp) / float(state.maxHp)
	_hp_fill.scale.x = maxf(.01, ratio)
	_hp_fill.position.x = -.415 * (1.0 - ratio)


func _pivot(parent: Node3D, at: Vector3) -> Node3D:
	var joint := Node3D.new()
	joint.position = at
	parent.add_child(joint)
	return joint


func _arc() -> ImmediateMesh:
	var geometry := ImmediateMesh.new()
	geometry.surface_begin(Mesh.PRIMITIVE_TRIANGLES)
	for i in range(20):
		var a := -1.39 + float(i) * .139
		var b := a + .139
		var i0 := Vector3(cos(a), 0, sin(a)) * .93
		var i1 := Vector3(cos(b), 0, sin(b)) * .93
		var o0 := Vector3(cos(a), 0, sin(a))
		var o1 := Vector3(cos(b), 0, sin(b))
		for point in [i0, o0, o1, i0, o1, i1]:
			geometry.surface_add_vertex(point)
	geometry.surface_end()
	return geometry
