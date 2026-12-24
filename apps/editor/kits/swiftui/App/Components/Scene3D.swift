import SceneKit
import SwiftUI

enum Solid {
    case box, sphere, cylinder, cone, torus
}

/// Un volume. `size` : largeur, hauteur, profondeur. `position` : son centre, y
/// vers le haut. `rotation` : degrés autour de x, puis y, puis z.
struct SceneObject {
    let shape: Solid
    let size: SIMD3<Float>
    let color: Color
    var position = SIMD3<Float>()
    var rotation = SIMD3<Float>()
}

/// Une scène 3D : quelques volumes simples et une lumière. Elle remplit la
/// place que lui donne l'écran.
struct Scene3D: UIViewRepresentable {
    let objects: [SceneObject]
    let alt: String
    /// Angle de vue, en degrés.
    var yaw: Float = 30
    var pitch: Float = 22
    /// Tourne lentement sur elle-même.
    var spin = false
    @Environment(\.accessibilityReduceMotion) private var still

    func makeUIView(context: Context) -> SCNView {
        let view = SCNView()
        view.backgroundColor = .clear
        view.antialiasingMode = .multisampling4X
        view.isUserInteractionEnabled = false
        view.isAccessibilityElement = true
        view.accessibilityTraits = .image
        return view
    }

    func updateUIView(_ view: SCNView, context: Context) {
        view.accessibilityLabel = alt
        view.scene = scene(context.environment)
    }

    private func scene(_ environment: EnvironmentValues) -> SCNScene {
        let scene = SCNScene()
        let world = SCNNode()
        for object in objects { world.addChildNode(node(object, environment)) }
        // Un seul bloc, centré : c'est lui qui tourne.
        let (low, high) = world.boundingBox
        let (a, b) = (SIMD3<Float>(low), SIMD3<Float>(high))
        world.simdPosition = -(a + b) / 2
        let turning = SCNNode()
        turning.addChildNode(world)
        if spin, !still {
            turning.runAction(.repeatForever(.rotateBy(x: 0, y: -2 * .pi, z: 0, duration: 14)))
        }
        scene.rootNode.addChildNode(turning)

        let camera = SCNNode()
        camera.camera = SCNCamera()
        camera.camera?.fieldOfView = 32
        camera.camera?.automaticallyAdjustsZRange = true
        camera.simdPosition = [0, 0, simd_length(b - a) / 2 * 0.95 / sin(16 * .pi / 180)]
        let arm = SCNNode()
        arm.simdEulerAngles = [-pitch * .pi / 180, yaw * .pi / 180, 0]
        arm.addChildNode(camera)
        scene.rootNode.addChildNode(arm)

        // La lumière suit la caméra : l'éclairage est le même sous tous les angles.
        arm.addChildNode(light(.ambient, 480))
        let sun = light(.directional, 620)
        sun.simdLook(at: [0.45, -0.8, -0.6])
        arm.addChildNode(sun)
        return scene
    }

    private func light(_ type: SCNLight.LightType, _ intensity: CGFloat) -> SCNNode {
        let node = SCNNode()
        node.light = SCNLight()
        node.light?.type = type
        node.light?.intensity = intensity
        return node
    }

    private func node(_ o: SceneObject, _ environment: EnvironmentValues) -> SCNNode {
        let (geometry, scale) = shape(o)
        let paint = SCNMaterial()
        let color = o.color.resolve(in: environment)
        paint.diffuse.contents = UIColor(
            red: CGFloat(color.red), green: CGFloat(color.green), blue: CGFloat(color.blue), alpha: 1
        )
        paint.specular.contents = UIColor(white: 0.25, alpha: 1)
        paint.lightingModel = .blinn
        geometry.materials = [paint]
        let body = SCNNode(geometry: geometry)
        body.simdScale = scale
        let node = SCNNode()
        node.addChildNode(body)
        let angle = o.rotation * .pi / 180
        node.simdOrientation = simd_quatf(angle: angle.z, axis: [0, 0, 1])
            * simd_quatf(angle: angle.y, axis: [0, 1, 0])
            * simd_quatf(angle: angle.x, axis: [1, 0, 0])
        node.simdPosition = o.position
        return node
    }

    /// Un volume d'Apple, et l'échelle qui lui donne ses trois tailles.
    private func shape(_ o: SceneObject) -> (SCNGeometry, SIMD3<Float>) {
        let (w, h, d) = (CGFloat(o.size.x), CGFloat(o.size.y), CGFloat(o.size.z))
        let deep: SIMD3<Float> = [1, 1, o.size.z / o.size.x]
        switch o.shape {
        case .box:
            return (SCNBox(width: w, height: h, length: d, chamferRadius: 0), [1, 1, 1])
        case .sphere:
            return (SCNSphere(radius: 0.5), o.size)
        case .cylinder:
            return (SCNCylinder(radius: w / 2, height: h), deep)
        case .cone:
            return (SCNCone(topRadius: 0, bottomRadius: w / 2, height: h), deep)
        case .torus:
            let tube = min(h / 2, w / 4)
            let tall = Float(h / 2 / tube)
            return (SCNTorus(ringRadius: w / 2 - tube, pipeRadius: tube), [1, tall, deep.z])
        }
    }
}
