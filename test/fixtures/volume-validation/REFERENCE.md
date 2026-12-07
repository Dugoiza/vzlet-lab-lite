# AeroSandbox rectangular-wing VLM reference

The JSON contains 35 runs of Peter Sharpe's AeroSandbox 4.2.10 at revision `edad83dd8bb6108dbb1b54aa76a6b34695844613`. The generator calls the upstream Python solver directly. It uses no VZLET solver output, tunnel pressure measurements or fitted coefficients. Both codes share thin-surface, inviscid horseshoe-vortex assumptions. Agreement tests the numerical implementation within that family. [Pinned upstream solver](https://github.com/peterdsharpe/AeroSandbox/blob/edad83dd8bb6108dbb1b54aa76a6b34695844613/aerosandbox/aerodynamics/aero_3D/vortex_lattice_method.py)

## Geometry and flow

The reconstruction uses the NASA TP-3151 rectangular wing's nominal aspect ratio of 6.6 and chord of 20.4 in (0.51816 m). Their product gives a full span of 3.419856 m and an area of 1.772032585 m². Doubling the 5.59 ft physical semispan in the report instead gives 3.407664 m. The solver meshes the zero-camber surface of NACA 0015 with straight square ends, zero sweep, dihedral, incidence and twist. It resolves both halves in free air. The model excludes tunnel walls, support endplate, fuselage, tail, viscous thickness effects, transition trips and separation. [NASA TP-3151, printed p. 3 and Fig. 4](https://ntrs.nasa.gov/api/citations/19920001763/downloads/19920001763.pdf)

The numerical comparison uses 12 m/s, zero sideslip and zero angular rates. AeroSandbox's sea-level ISA gives ρ = 1.2249991558877122 kg/m³ and q = 88.19993922391528 Pa. The tunnel pressure observations have their own Reynolds number and reference conditions. [NASA pressure fixture](../finite-wing-validation/REFERENCE.md)

## Matrix and quantities

Each angle (−4°, 0°, 4°, 8°, 12°) runs on uniform spanwise and chordwise meshes. The one-chord-row runs use 3, 6, 12, 24 and 48 strips per semispan. Two finer meshes use 24 strips × 4 chordwise panels and 48 × 8 per semispan. The 4° and 8° cases are primary, 12° extends the incidence range, and −4° and 0° check signs. The vortex core radius is 10⁻⁸ m and all trailing legs follow the freestream. Both higher-resolution meshes refine span and chord together. Their difference measures sensitivity to those mesh changes.

Each row records the wind-axis lift coefficient twice. For `clGamma`, each panel contributes ρ Γ (V∞ × **l**) with its signed bound-leg vector **l**. The generator sums the forces, transforms into wind axes, then divides the negative wind-z component by qS. For `clForce`, AeroSandbox returns its near-field `CL`, using the local velocity at each bound-leg centre. Both definitions give equal lift to the recorded precision for these runs. [Upstream force calculation](https://github.com/peterdsharpe/AeroSandbox/blob/edad83dd8bb6108dbb1b54aa76a6b34695844613/aerosandbox/aerodynamics/aero_3D/vortex_lattice_method.py#L332-L415)

Strips run from negative to positive span. Each has a centre `yM`, width `dyM`, chordwise sum of upstream vortex strengths `gammaM2s` (m²/s), and section circulation coefficient `cl = 2 gammaM2s / (V∞ c)`. The unswept geometry at zero sideslip makes the span-weighted sum of section coefficients equal to `clGamma`. Every run checks that identity, including the negative-incidence runs. Quantities in each row are rounded to 12 decimal places.

| α | CLΓ, 24 × 4 | CLΓ, 48 × 8 |
| ---: | ---: | ---: |
| −4° | −0.311902 | −0.312033 |
| 0° | 0 | 0 |
| 4° | 0.311902 | 0.312033 |
| 8° | 0.636486 | 0.636817 |
| 12° | 0.970704 | 0.971230 |

## Reproduction

From the site root, use Python with AeroSandbox's dependencies available and supply an existing clean checkout of the pinned upstream revision.

```powershell
py -3.13 -B tools/generate-aerosandbox-vlm-reference.py --upstream <path-to-AeroSandbox> --output aerosandbox-repeat.json
Get-FileHash aerosandbox-repeat.json, test/fixtures/volume-validation/aerosandbox-vlm.json
```

The file records the upstream revision, version from its checked-out package manifest, SHA-256 hashes of the imported source files, Python version and numerical dependency versions. The run prints the actual import paths. The fixture contains platform metadata only through the Python and package versions. Exact file hashes additionally depend on upstream working-tree line endings and floating-point rounding.
