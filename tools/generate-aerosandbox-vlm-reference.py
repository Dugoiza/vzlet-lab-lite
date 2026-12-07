import argparse
import hashlib
import inspect
import json
import platform
import subprocess
import sys
import tomllib
from importlib.metadata import version
from pathlib import Path

import numpy as np

REVISION = "edad83dd8bb6108dbb1b54aa76a6b34695844613"
CHORD_M = 0.51816
SPAN_M = 3.419856
AREA_M2 = CHORD_M * SPAN_M
SPEED_MS = 12.0
CORE_M = 1e-8
ANGLES_DEG = (-4, 0, 4, 8, 12)
MESHES = ((3, 1), (6, 1), (12, 1), (24, 1), (48, 1), (24, 4), (48, 8))


def pinned_upstream(root):
    def git(*args):
        return subprocess.check_output(["git", "-C", root, *args], text=True).strip()

    if git("rev-parse", "HEAD") != REVISION or git("status", "--porcelain", "--untracked-files=all"):
        raise ValueError(f"Expected clean AeroSandbox revision {REVISION} at {root}")
    project = tomllib.loads((root / "pyproject.toml").read_text("utf-8"))["project"]
    if (project["name"], project["version"]) != ("AeroSandbox", "4.2.10"):
        raise ValueError("Unexpected AeroSandbox project metadata")
    sys.path.insert(0, str(root))
    import aerosandbox as asb
    from aerosandbox.aerodynamics.aero_3D.vortex_lattice_method import calculate_induced_velocity_horseshoe

    sources = [asb, asb.VortexLatticeMethod, calculate_induced_velocity_horseshoe,
               asb.Wing, asb.Airfoil, asb.OperatingPoint, asb.Atmosphere]
    files = [Path(inspect.getfile(module)).resolve() for module in sources]
    hashes = {file.relative_to(root).as_posix(): hashlib.sha256(file.read_bytes()).hexdigest()
              for file in files}
    print(f"Imported {asb.__file__}; VLM {inspect.getfile(asb.VortexLatticeMethod)}")
    return asb, {
        "repository": "https://github.com/peterdsharpe/AeroSandbox",
        "revision": REVISION, "version": project["version"], "sourceSha256": hashes,
        "python": platform.python_version(),
        "packages": {p: version(p) for p in ("numpy", "scipy", "casadi")},
        "solver": "AeroSandbox.VortexLatticeMethod.run", "vortexCoreRadiusM": CORE_M,
        "wake": "freestream", "spanwiseSpacing": "uniform", "chordwiseSpacing": "uniform",
    }


def solve(asb, airplane, atmosphere, alpha, span_count, chord_count):
    op = asb.OperatingPoint(atmosphere=atmosphere, velocity=SPEED_MS, alpha=alpha, beta=0)
    vlm = asb.VortexLatticeMethod(
        airplane=airplane, op_point=op, run_symmetric_if_possible=False,
        spanwise_resolution=span_count, chordwise_resolution=chord_count,
        spanwise_spacing_function=np.linspace, chordwise_spacing_function=np.linspace,
        vortex_core_radius=CORE_M, align_trailing_vortices_with_wind=True,
    )
    result = vlm.run()
    gamma = np.asarray(vlm.vortex_strengths)
    dy = vlm.vortex_bound_leg[:, 1]
    centers = vlm.vortex_centers[:, 1]
    if gamma.size != 2 * span_count * chord_count or not np.allclose(dy, SPAN_M / (2 * span_count)):
        raise ValueError("Unexpected number or width of solved panels")
    force = atmosphere.density() * np.cross(vlm.steady_freestream_velocity, vlm.vortex_bound_leg) * gamma[:, None]
    wind_z = op.convert_axes(*force.sum(axis=0), from_axes="geometry", to_axes="wind")[2]
    cl_gamma = -wind_z / (op.dynamic_pressure() * AREA_M2)
    strips = []
    for indices in np.argsort(centers).reshape(2 * span_count, chord_count):
        y = centers[indices[0]]
        if not np.allclose(centers[indices], y, atol=1e-13, rtol=0):
            raise ValueError("Chordwise panels belong to different strips")
        circulation = gamma[indices].sum()
        strips.append({
            "yM": round(float(y), 12), "dyM": round(float(dy[indices[0]]), 12),
            "gammaM2s": round(float(circulation), 12),
            "cl": round(float(2 * circulation / (SPEED_MS * CHORD_M)), 12),
        })
    lift_from_strips = sum(s["cl"] * s["dyM"] / SPAN_M for s in strips)
    if abs(lift_from_strips - cl_gamma) > 1e-9:
        raise ValueError("Strip integration failed to recover projected Kutta-Joukowski lift")
    return {
        "alphaDeg": alpha, "spanPerSide": span_count, "chordwise": chord_count,
        "clGamma": round(float(cl_gamma), 12), "clForce": round(float(result["CL"]), 12),
        "strips": strips,
    }


def main():
    parser = argparse.ArgumentParser(description="Generate the rectangular-wing AeroSandbox VLM reference.")
    parser.add_argument("--upstream", type=Path, required=True)
    parser.add_argument("--output", type=Path, default=Path(__file__).resolve().parents[1]
                        / "test/fixtures/volume-validation/aerosandbox-vlm.json")
    args = parser.parse_args()
    asb, provenance = pinned_upstream(args.upstream.resolve())
    airfoil = asb.Airfoil(name="naca0015")
    wing = asb.Wing(symmetric=True, xsecs=[
        asb.WingXSec(xyz_le=[0, y, 0], chord=CHORD_M, twist=0, airfoil=airfoil)
        for y in (0, SPAN_M / 2)
    ])
    airplane = asb.Airplane(wings=[wing], s_ref=AREA_M2, b_ref=SPAN_M, c_ref=CHORD_M)
    atmosphere = asb.Atmosphere(altitude=0, method="isa")
    rho = float(atmosphere.density())
    fixture = {
        "schemaVersion": 1, "provenance": provenance,
        "geometry": {"airfoil": "NACA 0015", "spanM": SPAN_M, "chordM": CHORD_M,
                     "areaM2": AREA_M2, "aspectRatio": SPAN_M / CHORD_M, "planform": "rectangular",
                     "twistDeg": 0, "sweepDeg": 0, "incidenceDeg": 0, "dihedralDeg": 0},
        "flow": {"speedMps": SPEED_MS, "rhoKgM3": rho, "qPa": 0.5 * rho * SPEED_MS**2,
                 "atmosphere": "AeroSandbox ISA at 0 m", "betaDeg": 0},
        "rows": [solve(asb, airplane, atmosphere, a, n, m) for a in ANGLES_DEG for n, m in MESHES],
    }
    data = (json.dumps(fixture, indent=2, allow_nan=False) + "\n").encode("utf-8")
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_bytes(data)
    print(f"{len(fixture['rows'])} rows at {args.output}; sha256={hashlib.sha256(data).hexdigest()}")


if __name__ == "__main__":
    main()
