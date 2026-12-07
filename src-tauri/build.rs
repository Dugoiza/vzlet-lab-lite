use std::{fs, path::Path};

fn main() {
    let stage = Path::new("../release/public-web");
    println!("cargo:rerun-if-changed={}", stage.display());

    let map_dir = stage.join("assets/uch-dere");
    for suffix in ["core", "mid", "wide"] {
        let raster = map_dir.join(format!("school86-sat-{suffix}.webp"));
        assert!(
            !raster.exists(),
            "Legacy satellite raster in public app staging: {}",
            raster.display()
        );
    }
    let document = fs::read_to_string(stage.join("index.html"))
        .expect("Build the public app stage with node build.cjs --desktop-stage");
    assert!(
        !document.contains("id=\"field-school86-sat-")
            && !document.contains("World_Imagery/MapServer/tile"),
        "The public app must use the offline schematic map"
    );

    tauri_build::build()
}
