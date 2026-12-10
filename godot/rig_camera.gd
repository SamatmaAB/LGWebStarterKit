extends RefCounted

const FOV := 75.0
const NEAR := 1.0
const FAR := 10000.0


static func tile_bounds(rig: Dictionary) -> Rect2:
	var top := NEAR * tan(deg_to_rad(FOV / 2.0))
	var pixel_size := 2.0 * top / float(rig.worldHeight)
	var full_left := -float(rig.worldWidth) * pixel_size / 2.0
	var left := full_left + (int(rig.screenId) - 1) * float(rig.screenWidth) * pixel_size
	# Rect2 starts at the lower left in camera space, where positive Y points up.
	return Rect2(left, -top, float(rig.screenWidth) * pixel_size, float(rig.screenHeight) * pixel_size)


static func configure(camera: Camera3D, rig: Dictionary) -> void:
	var tile := tile_bounds(rig)
	camera.keep_aspect = Camera3D.KEEP_HEIGHT
	camera.set_frustum(tile.size.y, tile.get_center(), NEAR, FAR)


static func apply_pose(camera: Camera3D, world_height: float, pose: Dictionary, zoom: float) -> void:
	var distance := world_height / (2.0 * tan(deg_to_rad(FOV / 2.0)))
	camera.position = Vector3(float(pose.x), float(pose.y), distance * zoom)
	camera.look_at(Vector3.ZERO)
