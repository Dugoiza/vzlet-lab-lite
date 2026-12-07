"""Rebuild the pinned JSBSim engine pair from local archives on Windows."""
import argparse
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import shutil
import subprocess
import sys
import tarfile
import time
import zipfile


FREE_FLOOR = 6_200_000_000
RESERVE = 67_108_864
SOURCE_INPUT_SHA = "d235fd5ef97330d8b5a265cd662cbe0a75a896b6b6ed6bde3887c1beff5ae2a2"


def digest(source):
    return hashlib.file_digest(source, "sha256").hexdigest()


def file_sha(path):
    with path.open("rb") as stream:
        return digest(stream)


def check_hash(path, expected):
    if file_sha(path) != expected:
        raise ValueError(f"SHA-256 mismatch for {path.name}")


def require_space(directory, extra=0):
    available = shutil.disk_usage(directory).free
    if available < FREE_FLOOR + extra:
        raise RuntimeError(f"Disk guard: {available} available bytes, need {FREE_FLOOR + extra}")
    return available


def extract_source(archive, destination, record):
    check_hash(archive, record["sha256"])
    previous_names = set()
    count = size = 0
    with tarfile.open(archive, "r:gz") as contents:
        for member in contents:
            if member.isdir():
                continue
            path = PurePosixPath(member.name)
            parts = path.parts[1:]
            if (
                path.is_absolute() or not member.isfile() or not parts
                or any(part in (".", "..") or ":" in part or "\\" in part for part in parts)
            ):
                raise ValueError(f"Unsupported archive entry {path}")
            key = "/".join(parts).casefold()
            if key in previous_names:
                raise ValueError(f"Repeated archive path {path}")
            previous_names.add(key)
            target = destination.joinpath(*parts)
            target.parent.mkdir(parents=True, exist_ok=True)
            with contents.extractfile(member) as source, target.open("xb") as output:
                shutil.copyfileobj(source, output)
            count += 1
            size += member.size
    if (count, size) != (record["files"], record["expandedBytes"]):
        raise ValueError(f"The verified archive has an unexpected inventory: {archive.name}")


def logged(argv, cwd, env, log, timeout):
    print(f"Running {log.stem}", flush=True)
    with log.open("xb") as stream, subprocess.Popen(
        [str(arg) for arg in argv], cwd=cwd, env=env,
        stdin=subprocess.DEVNULL, stdout=stream, stderr=subprocess.STDOUT
    ) as process:
        try:
            deadline = time.monotonic() + timeout
            while process.poll() is None:
                require_space(log.parent, RESERVE)
                if time.monotonic() >= deadline:
                    raise RuntimeError(f"{log.stem} exceeded {timeout} seconds")
                try:
                    process.wait(timeout=4)
                except subprocess.TimeoutExpired:
                    pass
        except BaseException:
            if process.poll() is None:
                subprocess.run(["taskkill.exe", "/PID", str(process.pid), "/T", "/F"],
                               stdout=stream, stderr=subprocess.STDOUT, check=False, timeout=10)
            raise
        if process.returncode:
            raise RuntimeError(f"{log.stem} exited with {process.returncode}. See {log.name}")


def tool(name):
    installed = shutil.which(name)
    if not installed:
        raise RuntimeError(f"The pinned tool must be available locally: {name}")
    return installed


def env_config(sdk, output, source_date_epoch):
    temporary = output / "tmp"
    temporary.mkdir()
    em = sdk / "emscripten"
    config = output / "emscripten.config"
    settings = {
        "LLVM_ROOT": (sdk / "bin").as_posix(),
        "BINARYEN_ROOT": sdk.as_posix(),
        "NODE_JS": [Path(tool("node")).as_posix()],
        "CACHE": (em / "cache").as_posix()
    }
    config.write_text("".join(f"{key} = {value!r}\n" for key, value in settings.items()), encoding="utf-8")
    env = os.environ.copy()
    for key in ("EMCC_CFLAGS", "EMCC_DEBUG", "EMCC_FORCE_STDLIBS", "EMSDK", "EMSDK_NODE",
                "EMSDK_PYTHON", "EMSCRIPTEN", "CC", "CXX", "CFLAGS", "CXXFLAGS", "LDFLAGS"):
        env.pop(key, None)
    env.update(EM_CONFIG=str(config), EM_CACHE=str(em / "cache"), EMSDK_PYTHON=sys.executable,
               TEMP=str(temporary), TMP=str(temporary), PYTHONDONTWRITEBYTECODE="1",
               SOURCE_DATE_EPOCH=str(source_date_epoch),
               PATH=os.pathsep.join([str(em), str(sdk / "bin"), env["PATH"]]))
    return env


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--sources", required=True, type=Path, help="Directory containing the two locked source archives")
    parser.add_argument("--sdk-archive", required=True, type=Path, help="The pinned official Windows SDK ZIP")
    parser.add_argument("--sdk-install", required=True, type=Path, help="The SDK install directory extracted from that ZIP")
    parser.add_argument("--output", required=True, type=Path, help="A new directory for the unpacked source and build results")
    args = parser.parse_args()
    if os.name != "nt":
        parser.error("This recipe is for the locked Windows output.")
    lock_file = Path(__file__).with_name("jsbsim-offline-lock.json")
    check_hash(lock_file, SOURCE_INPUT_SHA)
    lock = json.loads(lock_file.read_text(encoding="utf-8"))
    output = args.output.resolve()
    sdk = args.sdk_install.resolve(strict=True)
    require_space(output.parent, 120_000_000)
    initial = require_space(output.parent)
    check_hash(args.sdk_archive, lock["sdk"]["sha256"])
    verified_tools = []
    with zipfile.ZipFile(args.sdk_archive) as archive:
        for name in ("bin/clang.exe", "bin/clang++.exe", "bin/wasm-ld.exe", "bin/llvm-ar.exe", "bin/wasm-opt.exe",
                     "emscripten/emcc.py", "emscripten/tools/building.py", "emscripten/src/settings.js",
                     "emscripten/cmake/Modules/Platform/Emscripten.cmake"):
            with archive.open(f"install/{name}") as archived:
                check_hash(sdk / name, digest(archived))
                verified_tools.append(name)
    output.mkdir(exist_ok=False)
    for record in lock["sources"]:
        extract_source(args.sources / record["name"], output / record["output"], record)
    wrapper = output / "wrapper"
    vendor = wrapper / "vendor/jsbsim"
    build = output / "build"
    em = sdk / "emscripten"
    patch = wrapper / "patches/jsbsim-emscripten-compat.patch"
    binding = wrapper / "generated/FGFDMExecBindings.cpp"
    cmake_input = wrapper / "cmake/CMakeLists.txt"
    check_hash(patch, lock["upstreamCompatibilityPatchSha256"])
    check_hash(binding, lock["committedBindingsSha256"])
    check_hash(cmake_input, lock["wrapperCmakeSha256"])
    env = env_config(sdk, output, lock["releaseSettings"]["sourceDateEpochForEmbeddedDateTime"])
    logged([sys.executable, em / "emcc.py", "--version"], output, env, output / "compiler.log", 45)
    if lock["toolVersions"]["compilerCommit"] not in (output / "compiler.log").read_text(encoding="utf-8"):
        raise ValueError("The compiler does not report the pinned Emscripten revision")
    git = tool("git")
    logged([git, "apply", "--check", patch], vendor, env, output / "upstream-patch-check.log", 25)
    logged([git, "apply", patch], vendor, env, output / "upstream-patch.log", 25)
    pivot = b"  -sMODULARIZE=1\n"
    cmake_data = cmake_input.read_bytes()
    if cmake_data.count(pivot) != 1:
        raise ValueError("The verified wrapper linker options could not be identified")
    cmake_input.write_bytes(cmake_data.replace(pivot, pivot + b"  -sDYNAMIC_EXECUTION=0\n", 1))
    check_hash(cmake_input, lock["patchedCmakeSha256"])

    cmake = tool("cmake")
    ninja = Path(tool("ninja")).as_posix()
    logged([cmake, "-G", "Ninja", "-S", wrapper / "cmake", "-B", build,
            f"-DCMAKE_TOOLCHAIN_FILE={(em/'cmake/Modules/Platform/Emscripten.cmake').as_posix()}",
            f"-DCMAKE_MAKE_PROGRAM={ninja}", f"-DJSBSIM_SOURCE_DIR={vendor.as_posix()}",
            f"-DJSBSIM_WASM_BINDINGS={binding.as_posix()}", "-DCMAKE_BUILD_TYPE=Release",
            "-DCMAKE_DISABLE_FIND_PACKAGE_PkgConfig=TRUE", "-DCMAKE_DISABLE_FIND_PACKAGE_CxxTest=TRUE"],
           output, env, output / "configure.log", 110)
    logged([cmake, "--build", build, "--target", "jsbsim_wasm", "--parallel", "3"],
           output, env, output / "build.log", 420)
    artifacts = {name: {"bytes":(build / name).stat().st_size, "sha256":file_sha(build / name)}
                 for name in lock["artifacts"]}
    receipt = {"byteExact":artifacts == lock["artifacts"], "artifacts":artifacts, "expected":lock["artifacts"],
               "sourceDateEpoch":lock["releaseSettings"]["sourceDateEpochForEmbeddedDateTime"],
               "inputLockSha256":file_sha(lock_file), "verifiedSdkFiles":verified_tools,
               "freeBefore":initial, "freeAfter":require_space(output)}
    (output / "Rebuild-Receipt.json").write_text(json.dumps(receipt, indent=2)+"\n", encoding="utf-8")
    print(json.dumps(receipt), flush=True)
    if not receipt["byteExact"]:
        raise RuntimeError("Rebuild produced different bytes. Keep both pairs and inspect the receipt.")


if __name__ == "__main__":
    main()
