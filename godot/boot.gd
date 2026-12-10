extends Node

const AQUARIUM := preload("res://aquarium.tscn")
const DEFENDERS := preload("res://defenders/arena.tscn")


func _ready() -> void:
	var scene := AQUARIUM
	if OS.has_feature("web"):
		var browser := JavaScriptBridge.get_interface("window")
		if browser.liquidGalaxyMode == "defenders":
			scene = DEFENDERS
	get_tree().change_scene_to_packed.call_deferred(scene)
