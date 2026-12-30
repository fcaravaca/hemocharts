use std::env;
use std::time::Instant;

use image::{DynamicImage, ImageFormat};
use plotters::prelude::*;

const W: u32 = 1200;
const H: u32 = 800;

const WORKLOADS: &[(u64, u64, &str)] = &[
    (0, 1000, "scatter_1k"),
    (0, 10000, "scatter_10k"),
    (0, 20000, "scatter_20k"),
    (1, 1000, "line_1k"),
    (1, 10000, "line_10k"),
    (2, 100, "bars_100"),
    (2, 1000, "bars_1k"),
];

fn make_data(kind: u64, n: u64) -> Vec<(f64, f64)> {
    (0..n)
        .map(|i| match kind {
            0 => (
                5000.0 + (i * 142857 % 100003) as f64,
                5000.0 + (i * i * 71 % 100043) as f64,
            ),
            1 => (
                i as f64,
                10.0 + ((i * 7919) % 1000) as f64 * 0.08,
            ),
            _ => (
                i as f64,
                5.0 + ((i * 2654435761) % 1000) as f64 * 0.09,
            ),
        })
        .collect()
}

fn ranges(kind: u64, pts: &[(f64, f64)]) -> (f64, f64, f64, f64) {
    if kind == 2 {
        let ymax = pts.iter().map(|p| p.1).fold(0.0_f64, f64::max) * 1.05;
        return (-0.5, pts.len() as f64 - 0.5, 0.0, ymax);
    }
    let mut xmin = f64::INFINITY;
    let mut xmax = f64::NEG_INFINITY;
    let mut ymin = f64::INFINITY;
    let mut ymax = f64::NEG_INFINITY;
    for &(x, y) in pts {
        xmin = xmin.min(x);
        xmax = xmax.max(x);
        ymin = ymin.min(y);
        ymax = ymax.max(y);
    }
    let xpad = (xmax - xmin) * 0.05;
    let ypad = (ymax - ymin) * 0.05;
    (xmin - xpad, xmax + xpad, ymin - ypad, ymax + ypad)
}

fn render_svg(kind: u64, pts: &[(f64, f64)]) -> Result<(u64, usize), Box<dyn std::error::Error>> {
    let (xmin, xmax, ymin, ymax) = ranges(kind, pts);
    let mut svg = String::new();
    let t0 = Instant::now();
    {
        let backend = SVGBackend::with_string(&mut svg, (W, H));
        let root = backend.into_drawing_area();
        root.fill(&WHITE)?;
        let mut chart = ChartBuilder::on(&root)
            .margin(20)
            .x_label_area_size(40)
            .y_label_area_size(55)
            .build_cartesian_2d(xmin..xmax, ymin..ymax)?;
        chart.configure_mesh().draw()?;
        match kind {
            0 => {
                chart.draw_series(
                    pts.iter()
                        .map(|&(x, y)| Circle::new((x, y), 3, RED.filled())),
                )?;
            }
            1 => {
                chart.draw_series(LineSeries::new(
                    pts.iter().copied(),
                    RED.stroke_width(1),
                ))?;
            }
            _ => {
                let bars = (0..pts.len()).map(|i| {
                    Rectangle::new(
                        [
                            (i as f64 - 0.4, 0.0),
                            (i as f64 + 0.4, pts[i].1),
                        ],
                        RED.filled(),
                    )
                });
                chart.draw_series(bars)?;
            }
        }
        root.present()?;
    }
    let ns = t0.elapsed().as_nanos() as u64;
    let bytes = svg.len();
    if bytes == 0 || !svg.contains("<svg") {
        return Err("plotters emitted invalid SVG".into());
    }
    Ok((ns, bytes))
}

fn render_png(kind: u64, pts: &[(f64, f64)]) -> Result<(u64, usize), Box<dyn std::error::Error>> {
    let (xmin, xmax, ymin, ymax) = ranges(kind, pts);
    let mut buf = vec![0u8; (W * H * 3) as usize];
    let t0 = Instant::now();
    {
        let backend = BitMapBackend::with_buffer(&mut buf, (W, H));
        let root = backend.into_drawing_area();
        root.fill(&WHITE)?;
        let mut chart = ChartBuilder::on(&root)
            .margin(20)
            .x_label_area_size(40)
            .y_label_area_size(55)
            .build_cartesian_2d(xmin..xmax, ymin..ymax)?;
        chart.configure_mesh().draw()?;
        match kind {
            0 => {
                chart.draw_series(
                    pts.iter()
                        .map(|&(x, y)| Circle::new((x, y), 3, RED.filled())),
                )?;
            }
            1 => {
                chart.draw_series(LineSeries::new(
                    pts.iter().copied(),
                    RED.stroke_width(1),
                ))?;
            }
            _ => {
                let bars = (0..pts.len()).map(|i| {
                    Rectangle::new(
                        [
                            (i as f64 - 0.4, 0.0),
                            (i as f64 + 0.4, pts[i].1),
                        ],
                        RED.filled(),
                    )
                });
                chart.draw_series(bars)?;
            }
        }
        root.present()?;
    }
    let img = image::RgbImage::from_raw(W, H, buf).ok_or("invalid bitmap buffer")?;
    let mut png = Vec::new();
    let mut cursor = std::io::Cursor::new(&mut png);
    DynamicImage::ImageRgb8(img).write_to(&mut cursor, ImageFormat::Png)?;
    let ns = t0.elapsed().as_nanos() as u64;
    let bytes = png.len();
    if !png.starts_with(&[0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]) {
        return Err("plotters emitted invalid PNG".into());
    }
    Ok((ns, bytes))
}

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let samples: usize = env::args()
        .nth(1)
        .unwrap_or_else(|| "5".to_string())
        .parse()?;
    println!("META plotters 0.3.7");
    for &(kind, n, label) in WORKLOADS {
        let pts = make_data(kind, n);
        render_svg(kind, &pts)?;
        for _ in 0..samples {
            let (ns, bytes) = render_svg(kind, &pts)?;
            println!("ROW {} svg {} {} - -", label, ns, bytes);
        }
        render_png(kind, &pts)?;
        for _ in 0..samples {
            let (ns, bytes) = render_png(kind, &pts)?;
            println!("ROW {} png {} {} - -", label, ns, bytes);
        }
    }
    Ok(())
}
