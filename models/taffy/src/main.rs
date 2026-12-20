//! An L1 configuration (models/layout/nest.mjs, the Lean oracle's input) laid out by Taffy, the layout engine of Dioxus,
//! Bevy and others: docs/adr/0029-taffy-host.md. Reads `[{config, W}]` on stdin and prints, for each case, the border
//! boxes `[x, y, w, h]` of the items in document order (an item, then its children), relative to the root's content
//! box: the order and origin of the Lean oracle's boxes. tests/lean-taffy.test.mjs compares the two.
use serde_json::{Value, json};
use std::io::Read;
use taffy::prelude::*;

fn num(v: &Value, k: &str) -> Option<f32> {
    v.get(k).and_then(Value::as_f64).map(|x| x as f32)
}
fn text<'a>(v: &'a Value, k: &str, d: &'a str) -> &'a str {
    v.get(k).and_then(Value::as_str).unwrap_or(d)
}
fn sides(v: &Value, k: &str) -> [f32; 4] {
    let mut s = [0.0; 4];
    if let Some(a) = v.get(k).and_then(Value::as_array) {
        for (i, x) in a.iter().take(4).enumerate() {
            s[i] = x.as_f64().unwrap_or(0.0) as f32;
        }
    }
    s
}
/// A written length, or None for `auto` and for a missing value.
fn written(v: &Value, k: &str) -> Option<f32> {
    num(v, k)
}
fn self_align(s: &str) -> AlignSelf {
    match s {
        "start" => AlignSelf::START,
        "end" => AlignSelf::END,
        "flex-start" => AlignSelf::FLEX_START,
        "flex-end" => AlignSelf::FLEX_END,
        "center" => AlignSelf::CENTER,
        _ => AlignSelf::STRETCH,
    }
}
fn line_of(v: &Value, k: &str) -> Line<GridPlacement> {
    let a = v.get(k).and_then(Value::as_array).expect("grid lines");
    Line { start: line(a[0].as_i64().unwrap() as i16), end: line(a[1].as_i64().unwrap() as i16) }
}

/// The declarations of a container (spec.mjs `containerDecls`): a nested one has no height of its own. Defaults and
/// keyword aliases are the ones models/lean/Main.lean reads (an omitted length is 0; start / end / normal).
fn container(c: &Value, s: &mut Style) {
    if text(c, "display", "flex") == "grid" {
        s.display = Display::Grid;
        s.grid_template_columns = c["columns"].as_array().unwrap().iter()
            .map(|t| match num(t, "px") { Some(px) => length(px), None => minmax(length(0.0), fr(num(t, "fr").unwrap())) })
            .collect();
        let rows = c["rows"].as_array().unwrap();
        s.grid_template_rows = rows.iter()
            .map(|t| if t.get("auto").and_then(Value::as_bool) == Some(true) { auto() } else { length(num(t, "px").unwrap_or(0.0)) })
            .collect();
        s.gap = Size { width: length(num(c, "columnGap").unwrap_or(0.0)), height: length(num(c, "rowGap").unwrap_or(0.0)) };
        if rows.iter().any(|t| t.get("auto").and_then(Value::as_bool) == Some(true)) {
            s.align_content = AlignContent::START;
        }
    } else {
        s.display = Display::Flex;
        s.flex_direction = FlexDirection::Row;
        let wrap = text(c, "wrap", "nowrap") == "wrap";
        s.flex_wrap = if wrap { FlexWrap::Wrap } else { FlexWrap::NoWrap };
        s.align_content = if wrap && matches!(text(c, "alignContent", "stretch"), "flex-start" | "start") { AlignContent::FLEX_START } else { AlignContent::STRETCH };
        s.gap = Size { width: length(num(c, "gap").unwrap_or(0.0)), height: length(0.0) };
        s.justify_content = match text(c, "justify", "flex-start") {
            "flex-end" | "end" => JustifyContent::FLEX_END,
            "center" => JustifyContent::CENTER,
            "space-between" => JustifyContent::SPACE_BETWEEN,
            "space-around" => JustifyContent::SPACE_AROUND,
            "space-evenly" => JustifyContent::SPACE_EVENLY,
            _ => JustifyContent::FLEX_START,
        };
        s.align_items = match text(c, "alignItems", "stretch") {
            "flex-start" | "start" => AlignItems::FLEX_START,
            "flex-end" | "end" => AlignItems::FLEX_END,
            "center" => AlignItems::CENTER,
            _ => AlignItems::STRETCH,
        };
    }
}

/// The declarations of item `it` of container `c` (spec.mjs `itemDecls`), on the page's reset (no edges, border-box).
fn item(c: &Value, it: &Value) -> Style {
    let mut s = Style::default();
    // An item is a block unless it is a container; its declared content is a block child.
    s.display = Display::Block;
    let (m, p, b) = (sides(it, "margin"), sides(it, "padding"), sides(it, "border"));
    s.margin = Rect { top: length(m[0]), right: length(m[1]), bottom: length(m[2]), left: length(m[3]) };
    s.padding = Rect { top: length(p[0]), right: length(p[1]), bottom: length(p[2]), left: length(p[3]) };
    s.border = Rect { top: length(b[0]), right: length(b[1]), bottom: length(b[2]), left: length(b[3]) };
    let edges = ["margin", "padding", "border", "boxSizing"].iter().any(|k| it.get(*k).is_some());
    s.box_sizing = if edges && text(it, "boxSizing", "content-box") == "content-box" { BoxSizing::ContentBox } else { BoxSizing::BorderBox };
    if let Some(h) = written(it, "height") {
        s.size.height = length(h);
    }
    if text(c, "display", "flex") == "grid" {
        s.grid_column = line_of(it, "column");
        s.grid_row = line_of(it, "row");
        s.justify_self = Some(self_align(text(it, "justify", "stretch")));
        s.align_self = Some(self_align(text(it, "align", "stretch")));
        if let Some(w) = written(it, "width") {
            s.size.width = length(w);
        }
    } else {
        s.flex_grow = num(it, "grow").unwrap_or(0.0);
        s.flex_shrink = num(it, "shrink").unwrap_or(1.0);
        // CSS floors an item's content box at zero while it resolves the flexible lengths (Flexbox §9.7 step 4c); Taffy
        // does not count that floor as a min violation. Written as border-box sizes, the floor is a min-width of
        // padding + border, which Taffy does count.
        let pb_x = p[1] + p[3] + b[1] + b[3];
        let outer = |v: f32| if s.box_sizing == BoxSizing::ContentBox { v + pb_x } else { v };
        // TAFFY_RAW leaves the sizes as written (tests/lean-taffy.test.mjs shows that the compensation is needed).
        let compensate = std::env::var("TAFFY_RAW").is_err();
        if compensate {
            s.flex_basis = length(outer(num(it, "basis").unwrap_or(0.0)));
            s.min_size.width = length(outer(num(it, "min").unwrap_or(0.0)).max(pb_x));
            if let Some(mx) = num(it, "max") { s.max_size.width = length(outer(mx)); }
            if s.box_sizing == BoxSizing::ContentBox { if let Some(h) = written(it, "height") { s.size.height = length(h + p[0] + p[2] + b[0] + b[2]); } }
            s.box_sizing = BoxSizing::BorderBox;
        } else {
            s.flex_basis = length(num(it, "basis").unwrap_or(0.0));
            s.min_size.width = length(num(it, "min").unwrap_or(0.0));
            if let Some(mx) = num(it, "max") { s.max_size.width = length(mx); }
        }
        if let Some(a) = it.get("align").and_then(Value::as_str) {
            s.align_self = Some(self_align(a));
        }
    }
    s
}

/// The item nodes of container `c`, each with its children; `order` collects them in document order.
fn items(t: &mut TaffyTree<()>, c: &Value, order: &mut Vec<NodeId>) -> Vec<NodeId> {
    c["items"].as_array().unwrap().iter().map(|it| {
        let mut s = item(c, it);
        let node = t.new_leaf(Style::default()).unwrap();
        order.push(node);
        let kids = if let Some(ch) = it.get("child") {
            container(ch, &mut s);
            items(t, ch, order)
        } else if let Some(h) = it.get("content").and_then(|x| num(x, "height")) {
            vec![t.new_leaf(Style { display: Display::Block, size: Size { width: auto(), height: length(h) }, ..Style::default() }).unwrap()]
        } else {
            vec![]
        };
        t.set_style(node, s).unwrap();
        t.set_children(node, &kids).unwrap();
        node
    }).collect()
}

fn layout(config: &Value, w: f32) -> Value {
    let mut t: TaffyTree<()> = TaffyTree::new();
    // Taffy rounds every edge to whole pixels by default; L1's boxes are exact rationals. TAFFY_ROUND keeps the rounding
    // (tests/lean-taffy.test.mjs shows that turning it off is needed).
    if std::env::var("TAFFY_ROUND").is_err() {
        t.disable_rounding();
    }
    let mut order = vec![];
    let kids = items(&mut t, config, &mut order);
    let mut s = Style { size: Size { width: length(w), height: auto() }, ..Style::default() };
    container(config, &mut s);
    if text(config, "display", "flex") != "grid" {
        s.size.height = length(num(config, "height").unwrap_or(0.0));
    }
    let root = t.new_with_children(s, &kids).unwrap();
    t.compute_layout(root, Size { width: AvailableSpace::Definite(w), height: AvailableSpace::MaxContent }).unwrap();
    // Taffy places a node relative to its parent's border box; the root has no edges, so its border box is its content box.
    let mut at = std::collections::HashMap::new();
    let mut walk = vec![(root, 0.0f32, 0.0f32)];
    while let Some((n, x, y)) = walk.pop() {
        for k in t.children(n).unwrap() {
            let l = t.layout(k).unwrap();
            let (kx, ky) = (x + l.location.x, y + l.location.y);
            at.insert(k, json!([kx, ky, l.size.width, l.size.height]));
            walk.push((k, kx, ky));
        }
    }
    Value::Array(order.iter().map(|n| at[n].clone()).collect())
}

fn main() {
    let mut input = String::new();
    std::io::stdin().read_to_string(&mut input).unwrap();
    let cases: Vec<Value> = serde_json::from_str(&input).unwrap();
    let out: Vec<Value> = cases.iter().map(|c| layout(&c["config"], num(c, "W").unwrap())).collect();
    println!("{}", Value::Array(out));
}
