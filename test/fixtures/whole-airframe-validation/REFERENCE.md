# NASA TN D-5700 whole-aircraft observations

Fink, Freeman and Greer measured the static loads on a full-scale, light single-engine low-wing airplane in the Langley full-scale tunnel. Figure 4 gives lift, drag and pitching moment with the propeller removed. The fixture uses the first seven open circles on each of the three curves against fuselage angle of attack. They represent the clean configuration with flaps at 0° and the gear retracted. The horizontal tail was installed. The squares and diamonds are other flap settings. Figure 5(a) identifies the separate propeller-operating, zero-thrust condition. [NASA catalog record](https://ntrs.nasa.gov/citations/19700013310) · [Figure 4, printed page 13](https://ntrs.nasa.gov/api/citations/19700013310/downloads/19700013310.pdf#page=15) · [Figure 5(a), printed page 14](https://ntrs.nasa.gov/api/citations/19700013310/downloads/19700013310.pdf#page=16)

## Test conditions and reference axes

The authors give approximately 93 ft/s (28.35 m/s) and Reynolds number 2.96 × 10⁶ for tests outside the two high-thrust cases. They corrected measured loads for flow misalignment, horizontal buoyancy, support-strut tare and jet-boundary effects. The selected series contains no numerical gas density, dynamic pressure, temperature, transition specification, trim schedule or instrument uncertainty. Figure 4 leaves specific sideslip, tail, tab, rudder and aileron settings unlabelled. The report describes stick-fixed stability and a geared all-moving tail. A model that selects neutral controls or zero sideslip should record those choices. The 260 hp and 355 hp figures on page 5 describe the powered-test thrust settings. The 3,100 lb maximum takeoff weight on page 4 is an airplane limit. The selected force test supplies neither a flight weight nor a flight loading/CG case. [Printed pages 2–5](https://ntrs.nasa.gov/api/citations/19700013310/downloads/19700013310.pdf#page=4)

Positive CL is upward, CD is aft and Cm is nose-up in the stability-axis convention. CL and CD use free-stream dynamic pressure times wing area, qS. Cm uses qS times the published mean aerodynamic chord. Alpha refers to the fuselage reference line. The moment reference is at longitudinal station 85, 7.08 ft aft of station 0, 1.00 ft below the fuselage reference line and 0.50 ft aft of the leading edge of the projected MAC (0.10 MAC). The report uses feet throughout its dimensioned drawing, with rounded metric quantities in parentheses. The 7.08 ft station offset starts at station 0, which is aft of the illustrated nose. [Symbols, printed pages 2–3](https://ntrs.nasa.gov/api/citations/19700013310/downloads/19700013310.pdf#page=4) · [Figures 1–2](https://ntrs.nasa.gov/api/citations/19700013310/downloads/19700013310.pdf#page=12)

## Airplane geometry

| Quantity | Report value | Interpretation |
| --- | --- | --- |
| Wing span, area, MAC, aspect ratio | 35.98 ft, 178 ft², 5.00 ft, 7.3 | The authors project the outboard leading edge through the fuselage for their MAC. The inboard wing has a glove. |
| Wing section and tip chord | Modified NACA 64₂A215, 3.25 ft | The authors faired out the trailing-edge cusp. The exact modified coordinates and dimensioned root chord are unavailable. |
| Incidence, dihedral and twist | +2° incidence, 5° dihedral, +1° at the left tip relative to the root | The nominal airplane had no twist. The test article had the measured left-side asymmetry. |
| Horizontal tail | 12.50 ft span, 3.40 ft root and 1.75 ft tip chords | All-moving tail with a geared tab. Tab deflection is 1.5 times tail deflection in the same sense. The test series leaves its incidence unspecified. |
| Overall length | 25.28 ft | Nose to aft extremity of the fin in Figure 2. |
| Propeller installation dimensions | 6.42 ft diameter, thrust axis 3° right and 2.75° down | Geometry of the powered installation shown in the drawing. The selected run removed the propeller. |

Figure 2 pairs 12.50 ft with 3.66 m and 25.28 ft with 8.70 m. The customary values yield 3.810 m and 7.705 m using 0.3048 m/ft. The fixture retains the printed feet. The JSON distinguishes dimensioned values from the pixel landmarks in `geometry.figure2`. The latter locate the moment reference and tail in plan view, and the nose, station origin, reference line, wing root outline and horizontal-tail silhouette in side view. The 656-pixel side-view length gives approximately 25.95 px/ft. At that scale a three-pixel picking allowance corresponds to 0.12 ft per landmark before any shape idealization. The tail root and tip x positions follow chord-dimension extension lines. The illustration provides no numerical tail aerodynamic-center location, exact root airfoil or measured tail area. A reconstruction of a trapezoidal tail or a symmetric single-panel wing adds modeling assumptions. [Airplane description, printed page 4](https://ntrs.nasa.gov/api/citations/19700013310/downloads/19700013310.pdf#page=6) · [Figure 2, printed page 11](https://ntrs.nasa.gov/api/citations/19700013310/downloads/19700013310.pdf#page=13)

## Figure 4 readings

| Nominal α (°) | Plotted α for CL (°) | CL | Plotted α for CD (°) | CD | Plotted α for Cm (°) | Cm |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| −4 | −4.01 | −0.0701 | −4.00 | 0.0304 | −4.01 | +0.0898 |
| −2 | −1.97 | 0.0976 | −2.00 | 0.0265 | −1.96 | +0.0419 |
| 0 | +0.03 | 0.2623 | −0.03 | 0.0288 | +0.04 | +0.0087 |
| 2 | 2.03 | 0.4232 | 1.98 | 0.0358 | 2.03 | −0.0378 |
| 4 | 4.05 | 0.5776 | 3.98 | 0.0419 | 3.99 | −0.0817 |
| 6 | 5.99 | 0.7398 | 6.01 | 0.0569 | 5.99 | −0.1278 |
| 8 | 8.01 | 0.8821 | 8.04 | 0.0688 | 8.00 | −0.1746 |

The settings are the first seven consecutive observations, including the negative-lift point, before the lift curve bends toward its maximum. `nominalAlphaDeg` pairs markers across the panels. Within one setting the independently read abscissae span up to 0.07°, about 1.46 pixels after accounting for scan tilt. Each plotted abscissa is available to a comparison runner. The graph-reading allowances are ±0.15° in alpha, ±0.006 in CL and CD, and ±0.015 in Cm. All four intervals describe reading the graph. The experimental precision and the acceptable error of a prediction are separate quantities.

## Reproduction

The fixture stores the source PDF SHA-256, the two rendered-page hashes, all panel grid corners, and every marker center. With Poppler 26.11.0, the following commands produce the coordinate frames used here. Page numbers include the two front-matter pages.

```sh
pdftoppm -f 12 -l 15 -r 180 -png NASA-TN-D-5700.pdf D5700
pdftoppm -f 16 -l 16 -r 180 -png NASA-TN-D-5700.pdf figure5
```

At 180 dpi Figure 4 occupies 1551 × 1987 pixels. Coordinates increase right and down. Open circles have a fitted radius of about eight pixels. Each center was located from the intensity contrast across its circular outline, then checked on an overlay. The force and moment scales use different vertical calibrations. For each, the four marked grid intersections span the calibrated interval from −5° to +10°. Interpolate across the upper and lower edges at fraction u, then down between these at fraction v. Invert that mapping at the marker center. The abscissa is −5° + 15°u. The ordinate is the upper coefficient bound minus v times the coefficient range. Recording coefficient values to four decimals and angles to 0.01° keeps a round-trip check possible. The three-pixel reading allowance covers selection of the ring center, grid strokes and scan distortion. It converts to approximately 0.144°, 0.0058 in CL/CD and 0.0145 in Cm before output rounding.

As an independent graph read, Figure 5(a) repeats the propeller-off condition as circles on separate axes, alongside zero-thrust squares. Reading those 21 circle centers gave maximum absolute differences of 0.13° in the plotted angle, 0.0031 in CL, 0.0043 in CD and 0.0111 in Cm relative to Figure 4. Both figures depict the same experiment. The check exercises symbol identification and calibration. Experimental repeatability would require a second run. [Figure 5(a), printed page 14](https://ntrs.nasa.gov/api/citations/19700013310/downloads/19700013310.pdf#page=16)
