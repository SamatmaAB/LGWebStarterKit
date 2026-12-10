extends SceneTree

const RigCamera := preload("res://rig_camera.gd")
var _failures := 0


func _initialize() -> void:
	call_deferred("_run")


func _run() -> void:
	var scene := preload("res://aquarium.tscn").instantiate()
	_check(scene.get_node("SnapshotBridge").get_script() == preload("res://snapshot_bridge.gd"),
		"aquarium is wired to the Web bridge")
	scene.free()
	var viewport := SubViewport.new()
	viewport.size = Vector2i(1080, 1920)
	root.add_child(viewport)
	var camera := Camera3D.new()
	viewport.add_child(camera)
	var checked := 0
	for screens in [1, 3, 5]:
		var rig := {"screenWidth": 1080, "screenHeight": 1920, "worldHeight": 1920,
			"worldWidth": 1080 * screens, "screenId": 1}
		var previous_right := 0.0
		for screen in range(1, screens + 1):
			rig.screenId = screen
			var tile := RigCamera.tile_bounds(rig)
			if screen > 1:
				_check(is_equal_approx(previous_right, tile.position.x), "adjacent edge")
			previous_right = tile.end.x
			_check(is_equal_approx(tile.size.aspect(), 1080.0 / 1920.0), "portrait aspect")
			_check(is_equal_approx(tile.get_center().x, 0.86324286 * (screen - (screens + 1) / 2.0)),
				"tile center at screen %d/%d" % [screen, screens])

			RigCamera.configure(camera, rig)
			var projection := camera.get_camera_projection()
			var left := projection * Vector4(tile.position.x, 0, -RigCamera.NEAR, 1)
			var right := projection * Vector4(tile.end.x, 0, -RigCamera.NEAR, 1)
			var top := projection * Vector4(tile.get_center().x, tile.end.y, -RigCamera.NEAR, 1)
			_check(is_equal_approx(left.x / left.w, -1.0), "projected left edge")
			_check(is_equal_approx(right.x / right.w, 1.0), "projected right edge")
			_check(is_equal_approx(top.y / top.w, 1.0), "projected top edge")
			checked += 1

	RigCamera.apply_pose(camera, 1920.0, {"x": 500.0, "y": -50.0}, 2.5)
	_check((-camera.global_basis.z).is_equal_approx(-camera.global_position.normalized()),
		"look-at uses the complete camera position")
	_check_flight_seam(camera)
	viewport.queue_free()
	print("Godot projection: %d tiles checked, %d failures." % [checked, _failures])
	quit(0 if _failures == 0 else 1)


func _check(condition: bool, description: String) -> void:
	if not condition:
		_failures += 1
		push_error(description)


func _check_flight_seam(camera: Camera3D) -> void:
	# Same pitched perspective pose on both tiles, with points at different heights and depths.
	camera.position = Vector3(0.0, 43.8, 23.8)
	camera.look_at(Vector3(0.0, 6.6, 0.0))
	var rig := {"screenWidth": 1080, "screenHeight": 1920, "worldWidth": 3240,
		"worldHeight": 1920, "screenId": 2}
	for position: Vector3 in [Vector3(15, 2, -9), Vector3(19, 8, 0), Vector3(17, 13, 12)]:
		rig.screenId = 2
		RigCamera.configure(camera, rig)
		var left := camera.unproject_position(position)
		rig.screenId = 3
		RigCamera.configure(camera, rig)
		var right := camera.unproject_position(position)
		_check(is_equal_approx(left.x - right.x, 1080.0), "3D seam horizontal equality")
		_check(is_equal_approx(left.y, right.y), "3D seam altitude equality")
