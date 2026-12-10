extends RefCounted

var _instances := MultiMesh.new()
var _used := 0


func _init(parent: Node3D, geometry: Mesh, paint: Material, bounds: AABB) -> void:
	_instances.transform_format = MultiMesh.TRANSFORM_3D
	_instances.mesh = geometry
	_instances.custom_aabb = bounds
	_instances.instance_count = 16
	_instances.visible_instance_count = 0
	var node := MultiMeshInstance3D.new()
	node.multimesh = _instances
	node.material_override = paint
	parent.add_child(node)


func begin(capacity: int) -> void:
	if capacity > _instances.instance_count:
		_instances.instance_count = maxi(capacity, _instances.instance_count * 2)
	_used = 0


func append(transform: Transform3D) -> void:
	_instances.set_instance_transform(_used, transform)
	_used += 1


func finish() -> void:
	_instances.visible_instance_count = _used
