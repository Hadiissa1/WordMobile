//! Règles des éléments visuels (format 0.2) : dessin 2D, scène 3D,
//! graphique, tableau et diagramme. Ce sont des données bornées, jamais du
//! code : ni balise SVG, ni script, ni adresse externe.

use std::collections::HashSet;

use serde_json::{Map, Value};

use super::{index, join, Checker};
use crate::{
    Code, CHART_KINDS, DIAGRAM_DIRECTIONS, MAX_CHART_POINTS, MAX_COORD, MAX_DIAGRAM_LINKS,
    MAX_DIAGRAM_NODES, MAX_PATH_CHARS, MAX_POLY_POINTS, MAX_SCENE_OBJECTS, MAX_SHAPES,
    MAX_TABLE_COLUMNS, MAX_TABLE_ROWS, NODE_SHAPES, SCENE_SHAPES, SHAPES, TEXT_ANCHORS,
};

/// Champs propres à un élément visuel, ou `None` pour les autres types.
pub(super) fn fields(ty: &str) -> Option<&'static [&'static str]> {
    Some(match ty {
        "drawing" => &["alt", "view", "shapes"],
        "scene" => &["alt", "objects", "camera", "spin"],
        "chart" => &["alt", "kind", "data"],
        "table" => &["columns", "rows"],
        "diagram" => &["alt", "direction", "nodes", "links"],
        _ => return None,
    })
}

/// Champs propres à une forme d'un dessin.
fn shape_fields(shape: &str) -> &'static [&'static str] {
    match shape {
        "rect" => &["x", "y", "width", "height", "radius"],
        "ellipse" => &["cx", "cy", "rx", "ry"],
        "line" | "polygon" => &["points"],
        "path" => &["d"],
        _ => &["x", "y", "text", "size", "anchor"],
    }
}

/// Tracé SVG : commandes, nombres et séparateurs seulement.
fn is_path(d: &str) -> bool {
    d.starts_with(['M', 'm'])
        && d.bytes()
            .all(|b| b"MmLlHhVvCcSsQqTtAaZz0123456789eE+-., \n".contains(&b))
}

impl Checker<'_> {
    pub(super) fn visual(&mut self, ty: &str, map: &Map<String, Value>, path: &str) {
        // Un visuel sans texte doit se décrire, comme une image.
        if ty != "table" {
            self.req_string(map, "alt", path, false);
        }
        match ty {
            "drawing" => self.drawing(map, path),
            "scene" => self.scene(map, path),
            "chart" => self.chart(map, path),
            "table" => self.table(map, path),
            _ => self.diagram(map, path),
        }
    }

    /// Liste obligatoire de `min` à `max` entrées.
    fn sized<'v>(
        &mut self,
        map: &'v Map<String, Value>,
        key: &str,
        path: &str,
        min: usize,
        max: usize,
    ) -> Option<&'v [Value]> {
        let v = self.required(map, key, path)?;
        self.sized_value(v, &join(path, key), min, max)
    }

    fn sized_value<'v>(
        &mut self,
        v: &'v Value,
        path: &str,
        min: usize,
        max: usize,
    ) -> Option<&'v [Value]> {
        let items = self.array(v, path)?;
        if !(min..=max).contains(&items.len()) {
            self.push(
                path,
                Code::InvalidLength,
                format!(
                    "entre {min} et {max} entrées attendues, reçu : {}",
                    items.len()
                ),
            );
            return None;
        }
        Some(items)
    }

    fn between(&mut self, v: &Value, path: &str, min: f64, max: f64) {
        if let Some(n) = self.number(v, path) {
            if !(min..=max).contains(&n) {
                self.push(
                    path,
                    Code::InvalidValue,
                    format!("nombre entre {min} et {max} attendu, reçu : {n}"),
                );
            }
        }
    }

    /// Taille strictement positive et bornée.
    fn extent(&mut self, v: &Value, path: &str) {
        if let Some(n) = self.number(v, path) {
            if n <= 0.0 || n > MAX_COORD {
                self.push(
                    path,
                    Code::InvalidValue,
                    format!("nombre strictement positif, {MAX_COORD} au plus, attendu, reçu : {n}"),
                );
            }
        }
    }

    fn req_coord(&mut self, map: &Map<String, Value>, key: &str, path: &str) {
        if let Some(v) = self.required(map, key, path) {
            self.between(v, &join(path, key), -MAX_COORD, MAX_COORD);
        }
    }

    fn req_extent(&mut self, map: &Map<String, Value>, key: &str, path: &str) {
        if let Some(v) = self.required(map, key, path) {
            self.extent(v, &join(path, key));
        }
    }

    fn opt_color(&mut self, map: &Map<String, Value>, key: &str, path: &str) {
        if let Some(v) = map.get(key) {
            self.color_value(v, &join(path, key));
        }
    }

    // ---------- dessin 2D ----------

    fn drawing(&mut self, map: &Map<String, Value>, path: &str) {
        if let Some(view) = self.required(map, "view", path) {
            let p = join(path, "view");
            if let Some(view) = self.object(view, &p, &["width", "height"]) {
                self.req_extent(view, "width", &p);
                self.req_extent(view, "height", &p);
            }
        }
        for (i, s) in self
            .sized(map, "shapes", path, 1, MAX_SHAPES)
            .unwrap_or_default()
            .iter()
            .enumerate()
        {
            self.shape(s, &index(&join(path, "shapes"), i));
        }
    }

    fn shape(&mut self, v: &Value, path: &str) {
        let Value::Object(raw) = v else {
            self.wrong_type(path, "forme (objet)", v);
            return;
        };
        let Some(kind) = self.required(raw, "shape", path) else {
            return;
        };
        if self.one_of(kind, &join(path, "shape"), SHAPES).is_none() {
            return;
        }
        let kind = kind.as_str().unwrap_or_default();
        let mut allowed = vec!["shape", "fill", "stroke", "strokeWidth", "opacity"];
        allowed.extend_from_slice(shape_fields(kind));
        let Some(map) = self.object(v, path, &allowed) else {
            return;
        };
        self.opt_color(map, "fill", path);
        self.opt_color(map, "stroke", path);
        if let Some(w) = map.get("strokeWidth") {
            self.between(w, &join(path, "strokeWidth"), 0.0, MAX_COORD);
        }
        if let Some(o) = map.get("opacity") {
            self.between(o, &join(path, "opacity"), 0.0, 1.0);
        }
        match kind {
            "rect" => {
                self.req_coord(map, "x", path);
                self.req_coord(map, "y", path);
                self.req_extent(map, "width", path);
                self.req_extent(map, "height", path);
                if let Some(r) = map.get("radius") {
                    self.between(r, &join(path, "radius"), 0.0, MAX_COORD);
                }
            }
            "ellipse" => {
                self.req_coord(map, "cx", path);
                self.req_coord(map, "cy", path);
                self.req_extent(map, "rx", path);
                self.req_extent(map, "ry", path);
            }
            "line" | "polygon" => {
                let min = if kind == "line" { 2 } else { 3 };
                let points = self.sized(map, "points", path, min, MAX_POLY_POINTS);
                for (i, point) in points.unwrap_or_default().iter().enumerate() {
                    self.numbers(point, &index(&join(path, "points"), i), 2, |c, n, p| {
                        c.between(n, p, -MAX_COORD, MAX_COORD);
                    });
                }
            }
            "path" => {
                if let Some(d) = self.req_string(map, "d", path, true) {
                    let p = join(path, "d");
                    if d.len() > MAX_PATH_CHARS {
                        self.push(
                            p,
                            Code::StringTooLong,
                            format!("tracé trop long (maximum {MAX_PATH_CHARS} caractères)"),
                        );
                    } else if !is_path(d) {
                        self.push(
                            p,
                            Code::InvalidValue,
                            "tracé SVG attendu : commence par M, puis commandes et nombres",
                        );
                    }
                }
            }
            _ => {
                self.req_coord(map, "x", path);
                self.req_coord(map, "y", path);
                self.req_string(map, "text", path, false);
                self.req_extent(map, "size", path);
                self.opt_one_of(map, "anchor", path, TEXT_ANCHORS);
            }
        }
    }

    /// Liste d'exactement `len` nombres, chacun vérifié par `f`.
    fn numbers(&mut self, v: &Value, path: &str, len: usize, f: impl Fn(&mut Self, &Value, &str)) {
        for (i, n) in self
            .sized_value(v, path, len, len)
            .unwrap_or_default()
            .iter()
            .enumerate()
        {
            f(self, n, &index(path, i));
        }
    }

    // ---------- scène 3D ----------

    fn scene(&mut self, map: &Map<String, Value>, path: &str) {
        let objects = self.sized(map, "objects", path, 1, MAX_SCENE_OBJECTS);
        for (i, o) in objects.unwrap_or_default().iter().enumerate() {
            let p = index(&join(path, "objects"), i);
            let Some(o) = self.object(o, &p, &["shape", "size", "position", "rotation", "color"])
            else {
                continue;
            };
            if let Some(shape) = self.required(o, "shape", &p) {
                self.one_of(shape, &join(&p, "shape"), SCENE_SHAPES);
            }
            if let Some(size) = self.required(o, "size", &p) {
                self.numbers(size, &join(&p, "size"), 3, |c, n, p| c.extent(n, p));
            }
            if let Some(v) = o.get("position") {
                self.numbers(v, &join(&p, "position"), 3, |c, n, p| {
                    c.between(n, p, -MAX_COORD, MAX_COORD);
                });
            }
            if let Some(v) = o.get("rotation") {
                self.numbers(v, &join(&p, "rotation"), 3, |c, n, p| {
                    c.between(n, p, -360.0, 360.0);
                });
            }
            self.opt_color(o, "color", &p);
        }
        if let Some(camera) = map.get("camera") {
            let p = join(path, "camera");
            if let Some(camera) = self.object(camera, &p, &["yaw", "pitch"]) {
                if let Some(v) = self.required(camera, "yaw", &p) {
                    self.between(v, &join(&p, "yaw"), -360.0, 360.0);
                }
                if let Some(v) = self.required(camera, "pitch", &p) {
                    self.between(v, &join(&p, "pitch"), -90.0, 90.0);
                }
            }
        }
        if let Some(spin) = map.get("spin") {
            self.boolean(spin, &join(path, "spin"));
        }
    }

    // ---------- graphique et tableau ----------

    fn chart(&mut self, map: &Map<String, Value>, path: &str) {
        if let Some(kind) = self.required(map, "kind", path) {
            self.one_of(kind, &join(path, "kind"), CHART_KINDS);
        }
        let data = self.sized(map, "data", path, 1, MAX_CHART_POINTS);
        for (i, d) in data.unwrap_or_default().iter().enumerate() {
            let p = index(&join(path, "data"), i);
            let Some(d) = self.object(d, &p, &["label", "value", "color"]) else {
                continue;
            };
            self.req_string(d, "label", &p, false);
            if let Some(v) = self.required(d, "value", &p) {
                self.non_negative(v, &join(&p, "value"));
            }
            self.opt_color(d, "color", &p);
        }
    }

    fn table(&mut self, map: &Map<String, Value>, path: &str) {
        let columns = self.sized(map, "columns", path, 1, MAX_TABLE_COLUMNS);
        for (i, c) in columns.unwrap_or_default().iter().enumerate() {
            self.string(c, &index(&join(path, "columns"), i), false);
        }
        let rows = self.sized(map, "rows", path, 0, MAX_TABLE_ROWS);
        for (i, row) in rows.unwrap_or_default().iter().enumerate() {
            let p = index(&join(path, "rows"), i);
            let Some(cells) = self.array(row, &p) else {
                continue;
            };
            if let Some(n) = columns.map(<[Value]>::len).filter(|n| *n != cells.len()) {
                self.push(
                    &p,
                    Code::InvalidLength,
                    format!(
                        "{n} cellules attendues (une par colonne), reçu : {}",
                        cells.len()
                    ),
                );
                continue;
            }
            for (j, c) in cells.iter().enumerate() {
                self.string(c, &index(&p, j), false);
            }
        }
    }

    // ---------- diagramme ----------

    fn diagram(&mut self, map: &Map<String, Value>, path: &str) {
        self.opt_one_of(map, "direction", path, DIAGRAM_DIRECTIONS);
        let mut ids = HashSet::new();
        let nodes = self.sized(map, "nodes", path, 1, MAX_DIAGRAM_NODES);
        // Un problème dans les nœuds ne doit pas en créer d'autres sur les liens.
        let before = self.issues.len();
        for (i, n) in nodes.unwrap_or_default().iter().enumerate() {
            let p = index(&join(path, "nodes"), i);
            let Some(n) = self.object(n, &p, &["id", "label", "shape", "color"]) else {
                continue;
            };
            if let Some(id) = self.required(n, "id", &p) {
                let ip = join(&p, "id");
                if let Some(id) = self.id(id, &ip) {
                    if ids.contains(&id) {
                        self.push(
                            ip,
                            Code::DuplicateId,
                            format!("id de nœud en double : {id}"),
                        );
                    } else {
                        ids.insert(id);
                    }
                }
            }
            self.req_string(n, "label", &p, false);
            self.opt_one_of(n, "shape", &p, NODE_SHAPES);
            self.opt_color(n, "color", &p);
        }
        let nodes_known = nodes.is_some() && self.issues.len() == before;
        let links = self.sized(map, "links", path, 0, MAX_DIAGRAM_LINKS);
        for (i, l) in links.unwrap_or_default().iter().enumerate() {
            let p = index(&join(path, "links"), i);
            let Some(l) = self.object(l, &p, &["from", "to", "label"]) else {
                continue;
            };
            for key in ["from", "to"] {
                let Some(v) = self.required(l, key, &p) else {
                    continue;
                };
                let kp = join(&p, key);
                if let Some(id) = self.id(v, &kp) {
                    if nodes_known && !ids.contains(&id) {
                        self.push(
                            kp,
                            Code::InvalidValue,
                            format!("nœud inconnu : {id} (absent de nodes)"),
                        );
                    }
                }
            }
            self.opt_string(l, "label", &p);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::is_path;

    #[test]
    fn traces_svg() {
        for ok in ["M0 0L10 10Z", "m 1.5,2 c 1e2 -3 4 5 6 7\nz"] {
            assert!(is_path(ok), "{ok}");
        }
        for bad in ["", "L0 0", "M0 0\"/><script>", "M0 0 url(#a)", "M0 0;"] {
            assert!(!is_path(bad), "{bad}");
        }
    }
}
