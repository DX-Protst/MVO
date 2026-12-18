use std::path::{Path, PathBuf};

/// The Foundry Local SDK stages its native runtime in Cargo's OUT_DIR. Copy it
/// to a stable resource directory so Tauri can include it in the installer.
fn copy_foundry_runtime() {
    let Ok(out_dir) = std::env::var("OUT_DIR") else {
        return;
    };
    let out_dir = PathBuf::from(out_dir);
    let Some(build_dir) = out_dir.ancestors().nth(3) else {
        return;
    };
    let foundry_root = build_dir.join("foundry-local-sdk");
    if !foundry_root.is_dir() {
        return;
    }
    let mut source: Option<PathBuf> = None;
    if let Ok(entries) = std::fs::read_dir(&foundry_root) {
        for entry in entries.flatten() {
            let candidate = entry.path().join("out");
            if candidate.join("foundry_local.dll").is_file() {
                source = Some(candidate);
                break;
            }
        }
    }
    let Some(source) = source else {
        return;
    };
    let manifest_dir = PathBuf::from(std::env::var("CARGO_MANIFEST_DIR").unwrap_or_default());
    let destination = manifest_dir.join("resources").join("foundry-runtime");
    let _ = std::fs::create_dir_all(&destination);
    if let Ok(entries) = std::fs::read_dir(&source) {
        for entry in entries.flatten() {
            let path = entry.path();
            if path.is_file() {
                copy_if_changed(&path, &destination.join(entry.file_name()));
            }
        }
    }
}

fn copy_if_changed(source: &Path, destination: &Path) {
    let same = std::fs::metadata(source)
        .ok()
        .and_then(|from| std::fs::metadata(destination).ok().map(|to| from.len() == to.len()))
        .unwrap_or(false);
    if !same {
        let _ = std::fs::copy(source, destination);
    }
}

fn main() {
    copy_foundry_runtime();
    tauri_build::build()
}
