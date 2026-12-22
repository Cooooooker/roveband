//! On iOS, builds the Swift that drives the Live Activity (`swift/`) into a static library for `apple.rs` to call:
//! ActivityKit has no Objective-C API. Nothing is built for other targets.

use std::{env, path::PathBuf, process::Command};

fn main() {
    println!("cargo:rerun-if-changed=swift");
    if env::var("CARGO_CFG_TARGET_OS").as_deref() != Ok("ios") {
        return;
    }
    let target = env::var("TARGET").unwrap();
    let arch = if target.starts_with("aarch64") { "arm64" } else { "x86_64" };
    let simulator = target.ends_with("-sim") || target.starts_with("x86_64");
    let sdk = if simulator { "iphonesimulator" } else { "iphoneos" };
    let minimum = env::var("IPHONEOS_DEPLOYMENT_TARGET").unwrap_or_else(|_| "15.0".into());
    let triple = format!("{arch}-apple-ios{minimum}{}", if simulator { "-simulator" } else { "" });
    let sdk_path = run("xcrun", &["--sdk", sdk, "--show-sdk-path"]);
    let out = PathBuf::from(env::var("OUT_DIR").unwrap());
    let lib = out.join("librovebandactivity.a");
    let status = Command::new("xcrun")
        .args(["--sdk", sdk, "swiftc", "-emit-library", "-static", "-parse-as-library", "-O"])
        .args(["-module-name", "RovebandActivity", "-target", &triple, "-sdk", &sdk_path])
        .args(["swift/RovebandActivityAttributes.swift", "swift/RovebandActivityBridge.swift"])
        .arg("-o")
        .arg(&lib)
        .status()
        .expect("swiftc runs");
    assert!(status.success(), "swiftc failed for {triple}");
    println!("cargo:rustc-link-search=native={}", out.display());
    println!("cargo:rustc-link-lib=static=rovebandactivity");
    // The Swift runtime is in iOS; the static compatibility shims the library asks for are in the toolchain.
    let toolchain = PathBuf::from(run("xcrun", &["--sdk", sdk, "--find", "swiftc"]));
    let shims = toolchain.parent().unwrap().parent().unwrap().join("lib/swift").join(sdk);
    println!("cargo:rustc-link-search=native={}", shims.display());
    println!("cargo:rustc-link-search=native={sdk_path}/usr/lib/swift");
    // `#available` calls ___isPlatformVersionAtLeast from clang's runtime, which rustc leaves out (-nodefaultlibs).
    let clang_rt = run("xcrun", &["--sdk", sdk, "clang", "-print-resource-dir"]);
    println!("cargo:rustc-link-search=native={clang_rt}/lib/darwin");
    println!("cargo:rustc-link-lib=static:-bundle=clang_rt.{}", if simulator { "iossim" } else { "ios" });
}

fn run(program: &str, args: &[&str]) -> String {
    let out = Command::new(program).args(args).output().expect("xcrun runs");
    assert!(out.status.success(), "{program} {args:?} failed");
    String::from_utf8(out.stdout).unwrap().trim().to_owned()
}
