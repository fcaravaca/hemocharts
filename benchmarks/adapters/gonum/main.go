package main

import (
	"bytes"
	"fmt"
	"image/color"
	"os"
	"runtime/debug"
	"strconv"
	"time"

	"gonum.org/v1/plot"
	"gonum.org/v1/plot/plotter"
	"gonum.org/v1/plot/vg"
	"gonum.org/v1/plot/vg/draw"
)

const (
	canvasW = 1200
	canvasH = 800
)

type workload struct {
	kind  int
	n     int
	label string
}

var workloads = []workload{
	{0, 1000, "scatter_1k"},
	{0, 10000, "scatter_10k"},
	{0, 20000, "scatter_20k"},
	{1, 1000, "line_1k"},
	{1, 10000, "line_10k"},
	{2, 100, "bars_100"},
	{2, 1000, "bars_1k"},
}

var red = color.RGBA{R: 179, G: 0, B: 27, A: 255}

func makeXY(kind, n int) plotter.XYs {
	xy := make(plotter.XYs, n)
	for i := 0; i < n; i++ {
		u := uint64(i)
		switch kind {
		case 0:
			xy[i] = plotter.XY{
				X: 5000 + float64(u*142857%100003),
				Y: 5000 + float64(u*u*71%100043),
			}
		case 1:
			xy[i] = plotter.XY{
				X: float64(u),
				Y: 10 + float64((u*7919)%1000)*0.08,
			}
		default:
			xy[i] = plotter.XY{
				X: float64(u),
				Y: 5 + float64((u*2654435761)%1000)*0.09,
			}
		}
	}
	return xy
}

func render(kind int, xy plotter.XYs, format string) (int64, int, error) {
	t0 := time.Now()
	p := plot.New()
	p.X.Label.Text = ""
	p.Y.Label.Text = ""
	switch kind {
	case 0:
		s, err := plotter.NewScatter(xy)
		if err != nil {
			return 0, 0, err
		}
		s.GlyphStyle = draw.GlyphStyle{
			Color:  red,
			Radius: vg.Points(2.16),
			Shape:  draw.CircleGlyph{},
		}
		p.Add(s)
	case 1:
		l, err := plotter.NewLine(xy)
		if err != nil {
			return 0, 0, err
		}
		l.LineStyle = draw.LineStyle{
			Color:    red,
			Width:    vg.Points(1),
			Dashes:   []vg.Length{},
			DashOffs: 0,
		}
		p.Add(l)
	default:
		vals := make(plotter.Values, len(xy))
		for i, pt := range xy {
			vals[i] = pt.Y
		}
		slot := 720.0 / float64(len(xy))
		bc, err := plotter.NewBarChart(vals, vg.Points(0.8*slot))
		if err != nil {
			return 0, 0, err
		}
		bc.Color = red
		bc.LineStyle.Width = 0
		p.Add(bc)
		p.X.Min = -0.5
		p.X.Max = float64(len(xy)) - 0.5
		p.Y.Min = 0
	}
	// gonum/plot's PNG canvas defaults to 96 dpi; 1200x800 px at 96 dpi = 12.5x8.333 in.
	wt, err := p.WriterTo(vg.Length(canvasW)*vg.Inch/96.0, vg.Length(canvasH)*vg.Inch/96.0, format)
	if err != nil {
		return 0, 0, err
	}
	var buf bytes.Buffer
	if _, err := wt.WriteTo(&buf); err != nil {
		return 0, 0, err
	}
	ns := time.Since(t0).Nanoseconds()
	data := buf.Bytes()
	if len(data) == 0 {
		return 0, 0, fmt.Errorf("empty %s output", format)
	}
	switch format {
	case "svg":
		if !bytes.Contains(data[:min(len(data), 1024)], []byte("<svg")) {
			return 0, 0, fmt.Errorf("invalid SVG output")
		}
	case "pdf":
		if !bytes.HasPrefix(data, []byte("%PDF")) {
			return 0, 0, fmt.Errorf("invalid PDF output")
		}
	case "png":
		sig := []byte{0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a}
		if !bytes.HasPrefix(data, sig) {
			return 0, 0, fmt.Errorf("invalid PNG output")
		}
	}
	return ns, len(data), nil
}

func min(a, b int) int {
	if a < b {
		return a
	}
	return b
}

func main() {
	samples := 5
	if len(os.Args) > 1 {
		v, err := strconv.Atoi(os.Args[1])
		if err != nil || v < 1 {
			fmt.Fprintln(os.Stderr, "invalid samples argument")
			os.Exit(2)
		}
		samples = v
	}
	version := "v0.17.0"
	if bi, ok := debug.ReadBuildInfo(); ok {
		for _, dep := range bi.Deps {
			if dep.Path == "gonum.org/v1/plot" {
				version = dep.Version
			}
		}
	}
	fmt.Printf("META gonum/plot %s\n", version)
	for _, w := range workloads {
		xy := makeXY(w.kind, w.n)
		for _, format := range []string{"svg", "pdf", "png"} {
			if _, _, err := render(w.kind, xy, format); err != nil {
				fmt.Fprintln(os.Stderr, err)
				os.Exit(1)
			}
			for k := 0; k < samples; k++ {
				ns, nbytes, err := render(w.kind, xy, format)
				if err != nil {
					fmt.Fprintln(os.Stderr, err)
					os.Exit(1)
				}
				fmt.Printf("ROW %s %s %d %d - -\n", w.label, format, ns, nbytes)
			}
		}
	}
}
