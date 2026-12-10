extends Node

signal snapshot_received(snapshot: Dictionary)

var _page: JavaScriptObject


func start() -> Dictionary:
	if not OS.has_feature("web"):
		push_error("Launch the Web export through the LGWebStarterKit server.")
		return {}
	_page = JavaScriptBridge.get_interface("liquidGalaxy")
	if _page == null:
		push_error("The Liquid Galaxy browser adapter is missing.")
		return {}
	var rig: Variant = JSON.parse_string(_page.ready())
	set_process(rig is Dictionary)
	return rig if rig is Dictionary else {}


func _ready() -> void:
	set_process(false)


func _process(_delta: float) -> void:
	var payload: String = _page.takeSnapshot()
	if payload.is_empty():
		return
	var snapshot: Variant = JSON.parse_string(payload)
	if snapshot is Dictionary:
		snapshot_received.emit(snapshot)
		_page.didApplySnapshot(snapshot.objects.size(), snapshot.settings.get("cameraZoom", 2.5))
