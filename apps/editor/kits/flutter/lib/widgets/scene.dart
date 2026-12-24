import 'dart:math' as math;
import 'dart:typed_data';
import 'dart:ui' as ui;

import 'package:material_ui/material_ui.dart';

enum Solid { box, sphere, cylinder, cone, torus }

typedef Vec3 = (double, double, double);

class SceneObject {
  const SceneObject(
    this.shape, {
    required this.size,
    this.position = (0, 0, 0),
    this.rotation = (0, 0, 0),
    required this.color,
  });

  final Solid shape;

  /// Largeur, hauteur, profondeur.
  final Vec3 size;

  /// Centre du volume, y vers le haut.
  final Vec3 position;

  /// Degrés autour de x, puis y, puis z.
  final Vec3 rotation;
  final Color color;
}

const _rad = math.pi / 180;
const _fov = 32 * _rad;

/// Une scène 3D : quelques volumes simples et une lumière. Elle remplit la
/// place que lui donne l'écran.
class Scene extends StatefulWidget {
  const Scene({
    super.key,
    required this.objects,
    required this.alt,
    this.yaw = 30,
    this.pitch = 22,
    this.spin = false,
  });

  final List<SceneObject> objects;
  final String alt;

  /// Angle de vue, en degrés.
  final double yaw;
  final double pitch;

  /// Tourne lentement sur elle-même.
  final bool spin;

  @override
  State<Scene> createState() => _SceneState();
}

class _SceneState extends State<Scene> with SingleTickerProviderStateMixin {
  late final _turn = AnimationController(
    vsync: this,
    duration: const Duration(seconds: 14),
  );
  late _World _world = _World(widget.objects);

  void _play() {
    if (widget.spin && !MediaQuery.disableAnimationsOf(context)) {
      if (!_turn.isAnimating) _turn.repeat();
    } else {
      _turn.stop();
    }
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    _play();
  }

  @override
  void didUpdateWidget(Scene old) {
    super.didUpdateWidget(old);
    _world = _World(widget.objects);
    _play();
  }

  @override
  void dispose() {
    _turn.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Semantics(
      image: true,
      label: widget.alt,
      child: ClipRect(
        child: CustomPaint(
          size: Size.infinite,
          painter: _ScenePainter(
            _world,
            widget.yaw,
            widget.pitch,
            _turn,
            widget.spin,
          ),
        ),
      ),
    );
  }
}

class _Vertex {
  const _Vertex(this.at, this.normal);
  final Vec3 at;
  final Vec3 normal;
}

/// Triangles de toute la scène, centrés.
class _World {
  _World(List<SceneObject> objects) {
    for (final o in objects) {
      for (final v in _build(o)) {
        final p = _rotate(v.at, o.rotation);
        points.add((
          p.$1 + o.position.$1,
          p.$2 + o.position.$2,
          p.$3 + o.position.$3,
        ));
        normals.add(_unit(_rotate(v.normal, o.rotation)));
        colors.add(o.color);
      }
    }
    double middle(double Function(Vec3) axis) {
      final all = points.map(axis);
      return (all.reduce(math.min) + all.reduce(math.max)) / 2;
    }

    final (x, y, z) = (
      middle((p) => p.$1),
      middle((p) => p.$2),
      middle((p) => p.$3),
    );
    for (final (i, p) in points.indexed) {
      points[i] = (p.$1 - x, p.$2 - y, p.$3 - z);
    }
    radius = points.map(_length).reduce(math.max);
  }

  final points = <Vec3>[];
  final normals = <Vec3>[];
  final colors = <Color>[];
  late final double radius;
}

double _length(Vec3 v) => math.sqrt(v.$1 * v.$1 + v.$2 * v.$2 + v.$3 * v.$3);

Vec3 _unit(Vec3 v) {
  final l = _length(v);
  return l == 0 ? v : (v.$1 / l, v.$2 / l, v.$3 / l);
}

Vec3 _rotate(Vec3 p, Vec3 r) {
  var (x, y, z) = p;
  final (cx, sx) = (math.cos(r.$1 * _rad), math.sin(r.$1 * _rad));
  (y, z) = (y * cx - z * sx, y * sx + z * cx);
  final (cy, sy) = (math.cos(r.$2 * _rad), math.sin(r.$2 * _rad));
  (x, z) = (x * cy + z * sy, -x * sy + z * cy);
  final (cz, sz) = (math.cos(r.$3 * _rad), math.sin(r.$3 * _rad));
  (x, y) = (x * cz - y * sz, x * sz + y * cz);
  return (x, y, z);
}

const _segments = 32;

List<_Vertex> _grid(int nu, int nv, _Vertex Function(double u, double v) at) {
  final out = <_Vertex>[];
  for (var i = 0; i < nu; i++) {
    for (var j = 0; j < nv; j++) {
      final a = at(i / nu, j / nv);
      final b = at((i + 1) / nu, j / nv);
      final c = at((i + 1) / nu, (j + 1) / nv);
      final d = at(i / nu, (j + 1) / nv);
      out.addAll([a, b, c, a, c, d]);
    }
  }
  return out;
}

List<_Vertex> _build(SceneObject o) {
  final (w, h, d) = o.size;
  final (a, b, c) = (w / 2, h / 2, d / 2);
  (double, double) circle(double u) =>
      (math.cos(u * 2 * math.pi), math.sin(u * 2 * math.pi));
  List<_Vertex> disc(double y, double up) => _grid(_segments, 4, (u, v) {
    final (x, z) = circle(u);
    return _Vertex((x * a * v, y, z * c * v), (0, up, 0));
  });
  switch (o.shape) {
    case Solid.box:
      // Chaque face est découpée : le tri par profondeur en a besoin.
      List<_Vertex> face(Vec3 Function(double s, double t) at, Vec3 n) =>
          _grid(4, 4, (u, v) => _Vertex(at(u * 2 - 1, v * 2 - 1), n));
      return [
        for (final s in [1.0, -1.0]) ...[
          ...face((u, v) => (s * a, u * b, v * c), (s, 0, 0)),
          ...face((u, v) => (u * a, s * b, v * c), (0, s, 0)),
          ...face((u, v) => (u * a, v * b, s * c), (0, 0, s)),
        ],
      ];
    case Solid.sphere:
      return _grid(_segments, _segments ~/ 2, (u, v) {
        final (x, z) = circle(u);
        final t = (v - 0.5) * math.pi;
        final s = (math.cos(t) * x, math.sin(t), math.cos(t) * z);
        return _Vertex(
          (s.$1 * a, s.$2 * b, s.$3 * c),
          (s.$1 / a, s.$2 / b, s.$3 / c),
        );
      });
    case Solid.torus:
      final tube = math.min(b, a / 2);
      final ring = a - tube;
      return _grid(_segments, _segments ~/ 2, (u, v) {
        final (x, z) = circle(u);
        final (p, q) = circle(v);
        final r = ring + tube * p;
        return _Vertex((r * x, b * q, r * z * d / w), (p * x, q, p * z));
      });
    case Solid.cylinder:
    case Solid.cone:
      final cone = o.shape == Solid.cone;
      return [
        ..._grid(_segments, 6, (u, v) {
          final (x, z) = circle(u);
          final r = cone ? 1 - v : 1.0;
          return _Vertex(
            (x * a * r, (v * 2 - 1) * b, z * c * r),
            (x / a, cone ? 1 / h : 0, z / c),
          );
        }),
        ...disc(-b, -1),
        if (!cone) ...disc(b, 1),
      ];
  }
}

class _ScenePainter extends CustomPainter {
  _ScenePainter(this.world, this.yaw, this.pitch, this.turn, this.spin)
    : super(repaint: turn);

  final _World world;
  final double yaw;
  final double pitch;
  final Animation<double> turn;
  final bool spin;

  static final _light = _unit((-0.45, 0.8, 0.6));
  static final _half = _unit((_light.$1, _light.$2, _light.$3 + 1));

  Vec3 _look(Vec3 p, double yaw) {
    final (cy, sy) = (math.cos(yaw * _rad), math.sin(yaw * _rad));
    final (cp, sp) = (math.cos(pitch * _rad), math.sin(pitch * _rad));
    final z = p.$1 * sy + p.$3 * cy;
    return (p.$1 * cy - p.$3 * sy, p.$2 * cp - z * sp, p.$2 * sp + z * cp);
  }

  /// Ce que la caméra voit ; un seul cadre pour tout un tour.
  late final Rect _frame = () {
    var (left, right) = (double.infinity, double.negativeInfinity);
    var (low, high) = (double.infinity, double.negativeInfinity);
    for (var t = 0; t < (spin ? 360 : 1); t += 15) {
      for (final p in world.points) {
        final (x, y, z) = _look(p, yaw + t);
        final far = _distance - z;
        left = math.min(left, x / far);
        right = math.max(right, x / far);
        low = math.min(low, y / far);
        high = math.max(high, y / far);
      }
    }
    return Rect.fromLTRB(left, low, right, high);
  }();

  late final double _distance = world.radius * 1.04 / math.sin(_fov / 2);

  Color _shade(Color c, Vec3 n) {
    double dot(Vec3 l) => math.max(0, n.$1 * l.$1 + n.$2 * l.$2 + n.$3 * l.$3);
    final light = 0.46 + 0.1 * n.$2 + 0.58 * dot(_light);
    final shine = math.pow(dot(_half), 40) * 0.24;
    double mix(double v) => (v * light + shine).clamp(0, 1).toDouble();
    return Color.from(
      alpha: 1,
      red: mix(c.r),
      green: mix(c.g),
      blue: mix(c.b),
    );
  }

  @override
  void paint(Canvas canvas, Size size) {
    if (size.isEmpty) return;
    final angle = yaw + turn.value * 360;
    final focal =
        0.92 *
        math.min(
          size.width / math.max(1e-6, _frame.width),
          size.height / math.max(1e-6, _frame.height),
        );
    final middle = _frame.center;
    final seen = [for (final p in world.points) _look(p, angle)];
    final at = [
      for (final (x, y, z) in seen)
        Offset(
          size.width / 2 + (x / (_distance - z) - middle.dx) * focal,
          size.height / 2 - (y / (_distance - z) - middle.dy) * focal,
        ),
    ];
    // Du plus loin au plus près : les volumes de devant cachent les autres.
    final triangles = [for (var i = 0; i < seen.length; i += 3) i];
    double depth(int i) => seen[i].$3 + seen[i + 1].$3 + seen[i + 2].$3;
    final depths = {for (final i in triangles) i: depth(i)};
    triangles.sort((a, b) => depths[a]!.compareTo(depths[b]!));

    final positions = Float32List(seen.length * 2);
    final colors = Int32List(seen.length);
    var n = 0;
    for (final t in triangles) {
      for (var k = t; k < t + 3; k++, n++) {
        positions[n * 2] = at[k].dx;
        positions[n * 2 + 1] = at[k].dy;
        final normal = _look(world.normals[k], angle);
        colors[n] = _shade(world.colors[k], normal).toARGB32();
      }
    }
    canvas.drawVertices(
      ui.Vertices.raw(ui.VertexMode.triangles, positions, colors: colors),
      BlendMode.dst,
      Paint(),
    );
  }

  @override
  bool shouldRepaint(_ScenePainter old) =>
      old.world != world || old.yaw != yaw || old.pitch != pitch;
}
