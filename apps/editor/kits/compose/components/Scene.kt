package com.example.app.components

import android.graphics.Canvas.VertexMode
import android.graphics.Paint
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.drawIntoCanvas
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.sin
import kotlin.math.sqrt

enum class Solid { Box, Sphere, Cylinder, Cone, Torus }

data class Vec3(val x: Float, val y: Float, val z: Float)

/**
 * Un volume. [size] : largeur, hauteur, profondeur. [position] : son centre, y
 * vers le haut. [rotation] : degrés autour de x, puis y, puis z.
 */
data class SceneObject(
    val shape: Solid,
    val size: Vec3,
    val color: Color,
    val position: Vec3 = Vec3(0f, 0f, 0f),
    val rotation: Vec3 = Vec3(0f, 0f, 0f),
)

/**
 * Une scène 3D : quelques volumes simples et une lumière. Elle remplit la place
 * que lui donne l'écran. [yaw] et [pitch] : angle de vue, en degrés ; [spin] :
 * elle tourne lentement sur elle-même.
 */
@Composable
fun Scene(
    objects: List<SceneObject>,
    alt: String,
    modifier: Modifier = Modifier,
    yaw: Float = 30f,
    pitch: Float = 22f,
    spin: Boolean = false,
) {
    val turn by if (spin && !reducedMotion()) {
        rememberInfiniteTransition("scene").animateFloat(
            initialValue = 0f,
            targetValue = 360f,
            animationSpec = infiniteRepeatable(tween(14_000, easing = LinearEasing)),
            label = "scene",
        )
    } else {
        remember { mutableFloatStateOf(0f) }
    }
    val world = remember(objects) { World(objects) }
    val camera = remember(world, yaw, pitch, spin) { Camera(world, yaw, pitch, spin) }
    val spoken = modifier.semantics {
        contentDescription = alt
        role = Role.Image
    }
    Canvas(spoken.clipToBounds()) {
        if (size.minDimension <= 0f) return@Canvas
        val (points, colors) = camera.shoot(yaw + turn, size)
        drawIntoCanvas {
            it.nativeCanvas.drawVertices(
                VertexMode.TRIANGLES, points.size, points, 0, null, 0, colors, 0, null, 0, 0, Paint(),
            )
        }
    }
}

private fun radians(degrees: Float) = degrees * PI.toFloat() / 180

private operator fun Vec3.plus(o: Vec3) = Vec3(x + o.x, y + o.y, z + o.z)
private operator fun Vec3.minus(o: Vec3) = Vec3(x - o.x, y - o.y, z - o.z)
private fun Vec3.dot(o: Vec3) = x * o.x + y * o.y + z * o.z
private fun Vec3.length() = sqrt(dot(this))
private fun Vec3.unit() = length().let { if (it == 0f) this else Vec3(x / it, y / it, z / it) }

private fun Vec3.rotated(by: Vec3): Vec3 {
    val (cx, sx) = cos(radians(by.x)) to sin(radians(by.x))
    val a = Vec3(x, y * cx - z * sx, y * sx + z * cx)
    val (cy, sy) = cos(radians(by.y)) to sin(radians(by.y))
    val b = Vec3(a.x * cy + a.z * sy, a.y, -a.x * sy + a.z * cy)
    val (cz, sz) = cos(radians(by.z)) to sin(radians(by.z))
    return Vec3(b.x * cz - b.y * sz, b.x * sz + b.y * cz, b.z)
}

private class Vertex(val at: Vec3, val normal: Vec3)

/** Triangles de toute la scène, centrés. */
private class World(objects: List<SceneObject>) {
    val points: List<Vec3>
    val normals: List<Vec3>
    val colors: List<Color>
    val radius: Float

    init {
        val solids = objects.map { it to build(it) }
        val placed = solids.flatMap { (o, list) -> list.map { it.at.rotated(o.rotation) + o.position } }
        val middle = Vec3(
            (placed.minOf { it.x } + placed.maxOf { it.x }) / 2,
            (placed.minOf { it.y } + placed.maxOf { it.y }) / 2,
            (placed.minOf { it.z } + placed.maxOf { it.z }) / 2,
        )
        points = placed.map { it - middle }
        normals = solids.flatMap { (o, list) -> list.map { it.normal.rotated(o.rotation).unit() } }
        colors = solids.flatMap { (o, list) -> list.map { o.color } }
        radius = points.maxOf { it.length() }
    }
}

private const val SEGMENTS = 32

private fun grid(nu: Int, nv: Int, at: (u: Float, v: Float) -> Vertex): List<Vertex> = buildList {
    for (i in 0 until nu) {
        for (j in 0 until nv) {
            val a = at(i.toFloat() / nu, j.toFloat() / nv)
            val b = at((i + 1f) / nu, j.toFloat() / nv)
            val c = at((i + 1f) / nu, (j + 1f) / nv)
            val d = at(i.toFloat() / nu, (j + 1f) / nv)
            addAll(listOf(a, b, c, a, c, d))
        }
    }
}

private fun circle(u: Float) = cos(u * 2 * PI.toFloat()) to sin(u * 2 * PI.toFloat())

private fun build(o: SceneObject): List<Vertex> {
    val (w, h, d) = o.size
    val (a, b, c) = Vec3(w / 2, h / 2, d / 2)
    fun disc(y: Float, up: Float) = grid(SEGMENTS, 4) { u, v ->
        val (x, z) = circle(u)
        Vertex(Vec3(x * a * v, y, z * c * v), Vec3(0f, up, 0f))
    }
    return when (o.shape) {
        // Chaque face est découpée : le tri par profondeur en a besoin.
        Solid.Box -> listOf(1f, -1f).flatMap { s ->
            fun face(normal: Vec3, at: (Float, Float) -> Vec3) =
                grid(4, 4) { u, v -> Vertex(at(u * 2 - 1, v * 2 - 1), normal) }
            face(Vec3(s, 0f, 0f)) { u, v -> Vec3(s * a, u * b, v * c) } +
                face(Vec3(0f, s, 0f)) { u, v -> Vec3(u * a, s * b, v * c) } +
                face(Vec3(0f, 0f, s)) { u, v -> Vec3(u * a, v * b, s * c) }
        }
        Solid.Sphere -> grid(SEGMENTS, SEGMENTS / 2) { u, v ->
            val (x, z) = circle(u)
            val t = (v - 0.5f) * PI.toFloat()
            val p = Vec3(cos(t) * x, sin(t), cos(t) * z)
            Vertex(Vec3(p.x * a, p.y * b, p.z * c), Vec3(p.x / a, p.y / b, p.z / c))
        }
        Solid.Torus -> {
            val tube = min(b, a / 2)
            grid(SEGMENTS, SEGMENTS / 2) { u, v ->
                val (x, z) = circle(u)
                val (p, q) = circle(v)
                val r = a - tube + tube * p
                Vertex(Vec3(r * x, b * q, r * z * d / w), Vec3(p * x, q, p * z))
            }
        }
        Solid.Cylinder, Solid.Cone -> {
            val cone = o.shape == Solid.Cone
            val side = grid(SEGMENTS, 6) { u, v ->
                val (x, z) = circle(u)
                val r = if (cone) 1 - v else 1f
                Vertex(Vec3(x * a * r, (v * 2 - 1) * b, z * c * r), Vec3(x / a, if (cone) 1 / h else 0f, z / c))
            }
            side + disc(-b, -1f) + if (cone) emptyList() else disc(b, 1f)
        }
    }
}

private val light = Vec3(-0.45f, 0.8f, 0.6f).unit()
private val half = Vec3(light.x, light.y, light.z + 1).unit()

private class Camera(private val world: World, yaw: Float, private val pitch: Float, spin: Boolean) {
    private val distance = world.radius * 1.04f / sin(radians(16f))

    /** Ce que la caméra voit ; un seul cadre pour tout un tour. */
    private var left = Float.POSITIVE_INFINITY
    private var right = Float.NEGATIVE_INFINITY
    private var low = Float.POSITIVE_INFINITY
    private var high = Float.NEGATIVE_INFINITY

    init {
        for (turn in 0 until (if (spin) 360 else 1) step 15) {
            for (p in world.points) {
                val seen = look(p, yaw + turn)
                val far = distance - seen.z
                left = min(left, seen.x / far)
                right = max(right, seen.x / far)
                low = min(low, seen.y / far)
                high = max(high, seen.y / far)
            }
        }
    }

    private fun look(p: Vec3, yaw: Float): Vec3 {
        val (cy, sy) = cos(radians(yaw)) to sin(radians(yaw))
        val (cp, sp) = cos(radians(pitch)) to sin(radians(pitch))
        val z = p.x * sy + p.z * cy
        return Vec3(p.x * cy - p.z * sy, p.y * cp - z * sp, p.y * sp + z * cp)
    }

    private fun shade(color: Color, normal: Vec3): Int {
        val bright = 0.46f + 0.1f * normal.y + 0.58f * max(0f, normal.dot(light))
        val shine = max(0f, normal.dot(half)).pow(40) * 0.24f
        fun mix(v: Float) = (v * bright + shine).coerceIn(0f, 1f)
        return Color(mix(color.red), mix(color.green), mix(color.blue)).toArgb()
    }

    /** Triangles à l'écran, du plus loin au plus près : ceux de devant cachent les autres. */
    fun shoot(yaw: Float, size: Size): Pair<FloatArray, IntArray> {
        val focal = 0.92f * min(size.width / max(1e-6f, right - left), size.height / max(1e-6f, high - low))
        val seen = world.points.map { look(it, yaw) }
        val order = (seen.indices step 3).sortedBy { seen[it].z + seen[it + 1].z + seen[it + 2].z }
        val points = FloatArray(seen.size * 2)
        val colors = IntArray(seen.size)
        var n = 0
        for (t in order) {
            for (k in t until t + 3) {
                val far = distance - seen[k].z
                points[n * 2] = size.width / 2 + (seen[k].x / far - (left + right) / 2) * focal
                points[n * 2 + 1] = size.height / 2 - (seen[k].y / far - (low + high) / 2) * focal
                colors[n++] = shade(world.colors[k], look(world.normals[k], yaw))
            }
        }
        return points to colors
    }
}
