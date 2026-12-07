# NASA TP-3151 finite-wing lift observations

McAlister and Takahashi (1991) measured pressures on an untwisted rectangular NACA 0015 semispan wing in the NASA Ames 7- by 10-Foot Subsonic Wind Tunnel No. 2. This fixture uses the open circles labelled Re = 1.0 × 10⁶ in Figures 24 and 25. The test geometry and pressure instrumentation are described on printed page 3. The reported chord is 20.4 in. Figure 4 gives the physical semispan as 5.59 ft. The authors quote an aspect ratio of 6.6 based on the full tip-to-tip span. The 3-D configuration used a square tip, a support endplate at the root and a free tip without an opposing image endplate. The authors discuss the effect of the support on the innermost load on printed page 7. [NASA record](https://ntrs.nasa.gov/citations/19920001763) · [Report PDF](https://ntrs.nasa.gov/api/citations/19920001763/downloads/19920001763.pdf)

The pressure results are presented as measured in the tunnel. The authors give wall-correction methods separately in the appendix. The description and legends of these pressure series leave trip status unspecified. The serrated-tape trials described on printed page 12 concern trailing-vortex velocity measurements. The final lift coefficients in Figures 24 and 25 have no reported pointwise instrument uncertainty. The fixture records each of these unknowns as `null`. [Report, printed pages 2–3, 7 and 12](https://ntrs.nasa.gov/api/citations/19920001763/downloads/19920001763.pdf)

## Observables

| Angle | Scope | Fig. 24 local section lift | Fig. 25 integrated wing lift |
| --- | --- | --- | --- |
| 4° | Primary | 24(a), 10 stations | 0.38 |
| 8° | Primary | 24(b), 11 stations | 0.77 |
| 12° | Higher-incidence extension | 24(c), 12 stations | 1.18 |

Figure 24 gives local section lift from pressures at each station. Figure 25 gives the report's integration of the section loads over the span. These quantities share pressure measurements. The 12° case is kept separate because the report describes strong changes to near-tip pressure at angles above 8°. The primary angles define the lower-incidence comparison range. They supply no transition or separation measurements for individual stations. [Report, printed pages 6–8 and 57–59](https://ntrs.nasa.gov/api/citations/19920001763/downloads/19920001763.pdf)

The `eta` field is the published root-to-tip coordinate `y/s` in the Figure 6 table. The figure identifies 12 stations with taps on both surfaces. Two additional rows at 0.959 and 0.984 have upper-surface taps only. The `etaReadout` and `alphaReadoutDeg` fields are independent abscissa checks reconstructed from the plot pixels. Each selected angle has one whole-wing marker. [Figure 6, printed page 32](https://ntrs.nasa.gov/api/citations/19920001763/downloads/19920001763.pdf#page=42)

## Digitization

The `source.pdfSha256` field identifies the original PDF. The pixel coordinates refer to full pages rendered with Poppler 26.11.0 using the following commands. The PDF page numbers include the title pages. Figures 24 and 25 occupy printed pages 57–59.

```sh
pdftoppm -f 42 -l 42 -r 185 -png TP3151.pdf station-grid
pdftoppm -f 67 -l 69 -r 185 -png TP3151.pdf NASA-TP3151
```

Each section marker was checked against the PDF's embedded monochrome page image at its native resolution. Complete circular outlines and exposed hollow circular arcs can identify open circles above overprinted symbols. The three unresolved positions have pixel bounding boxes and individual reasons in `omissions`. At 4° the station at 0.773 is solidly overprinted, and the square marker and right frame obscure the circle at 0.994. At 8° the short exposed edge at 0.974 cannot establish the marker shape. The omissions have no assigned lift or interpolation.

For each top panel the four frame corners come from intersections of fitted frame-stroke centerlines. In `digitization.figures`, `cornersPx` follows top-left, top-right, bottom-left, bottom-right. Interpolate between the top corners and between the bottom corners at the same horizontal fraction `u`, then interpolate between these points at a downward fraction `v`. Solve for `u` and `v` at each recorded marker center. With zero minima in these panels, the plotted abscissa is `u × xMax` and lift is `(1 − v) × yMax`. This mapping accounts for the tilt of each panel. Pixel origins are at the upper left. The source-observation fields `cl` use two decimal places. Extra digits in the abscissa checks and fitted corner coordinates allow recalculation.

The chart-reading allowance is nine pixels, covering an approximately seven-pixel symbol radius, center selection and frame-line registration. At this raster scale the section axes span approximately 430 px per 1.4 lift units, the integrated axis spans 430 px per 1.6, and the span axis covers 520 px. Converting the allowance to axis units and including rounding gives the conservative half-widths 0.035 for section lift, 0.040 for integrated lift and 0.018 for plot-read `y/s`. The printed Figure 6 abscissae retain the precision tabulated by the authors. These bands quantify reading the chart. Experimental uncertainty and model acceptance thresholds require separate evidence.
