fn main() {
    // whisper.cpp's Metal code uses @available(), which needs clang's runtime (___isPlatformVersionAtLeast).
    // Rust links with `cc` but doesn't pull it in, so link libclang_rt.osx.a explicitly on macOS.
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("macos") {
        if let Ok(out) = std::process::Command::new("clang").arg("--print-resource-dir").output() {
            let dir = String::from_utf8_lossy(&out.stdout).trim().to_string();
            let lib = std::path::Path::new(&dir).join("lib/darwin/libclang_rt.osx.a");
            if lib.exists() {
                println!("cargo:rustc-link-arg={}", lib.display());
            } else {
                println!("cargo:warning=libclang_rt.osx.a not found in {dir}");
            }
        }
    }
    tauri_build::build()
}
