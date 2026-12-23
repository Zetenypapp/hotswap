/// App commands, so capabilities can grant them per window (the map window gets only `map_*`).
const COMMANDS: &[&str] = &[
    "load_data", "save_data", "scan_library", "running_game", "launch_game", "set_hotkeys",
    "fetch_home", "fetch_source", "log_ui", "export_logs", "close_game", "trainer_set", "trainer_action", "setup_check", "catalog_remote", "boost_apps", "boost_set", "boost_clean", "boost_hw", "clips_status", "clips_command", "clips_open", "clips_settings", "clips_notice", "set_close_to_tray", "get_autostart", "set_autostart",
    "map_show", "map_hide", "map_world", "map_background", "check_update", "install_update", "app_version", "overlay_notify", "overlay_close", "overlay_menu", "overlay_input", "overlay_ready", "overlay_fit", "mods_release", "ts_search", "ts_list", "ts_install", "ts_install_file", "ts_set_enabled", "ts_remove", "voice_start", "voice_options", "voice_stop", "voice_state", "voice_send", "system_stats", "system_stats_full", "fps_allow", "fps_status", "discord_presence", "radar_show", "set_mini", "fmods_list", "fmods_set_enabled", "fmods_remove", "fmods_install", "fmods_downloads", "fmods_pick", "nexus_search", "mods_state", "mods_search", "mods_install", "mods_uninstall", "mods_set_enabled", "mods_updates", "map_player", "map_teleport", "map_pins_load", "map_pins_save", "mc_sync", "mc_status", "mc_live", "mc_structures", "mc_regions", "mc_worlds", "mc_generate", "save_backup", "save_backups", "save_backup_open", "save_backup_pick", "save_backup_restore", "custom_game_add", "custom_game_remove", "custom_game_rename", "custom_game_art", "engine_state", "engine_install", "engine_remove",
];

/// Builds HotSwap's GTA V plugin (gta-asi, a Script Hook V .asi) so the app can carry it.
fn build_gta_asi() {
    let dir = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("..").join("gta-asi");
    println!("cargo:rerun-if-changed={}", dir.join("src").display());
    println!("cargo:rerun-if-changed={}", dir.join("Cargo.toml").display());
    let target = dir.join("target");
    let status = std::process::Command::new(std::env::var("CARGO").unwrap_or_else(|_| "cargo".into()))
        .args(["build", "--release", "--manifest-path"])
        .arg(dir.join("Cargo.toml"))
        .arg("--target-dir")
        .arg(&target)
        // Settings meant for HotSwap itself, not for the plugin.
        .env_remove("RUSTFLAGS")
        .env_remove("CARGO_ENCODED_RUSTFLAGS")
        .env_remove("CARGO_TARGET_DIR")
        .status()
        .expect("couldn't run cargo for gta-asi");
    assert!(status.success(), "building gta-asi failed");
    println!("cargo:rustc-env=HOTSWAP_GTA_ASI={}", target.join("release").join("hotswap_gta.dll").display());
}

/// tauri.conf.json bundles the mod engine (externalBin), and Tauri checks that the file exists on
/// every build. scripts/build-engine.cmd puts the real one there before `cargo tauri dev/build`;
/// for plain cargo builds (CI, tests) an empty stand-in is enough, and the app treats an empty
/// engine as missing.
fn engine_placeholder() {
    let p = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("binaries").join("hotswap-engine-x86_64-pc-windows-msvc.exe");
    if !p.exists() {
        let _ = std::fs::create_dir_all(p.parent().unwrap());
        let _ = std::fs::write(&p, b"");
    }
}

fn main() {
    engine_placeholder();
    build_gta_asi();
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(tauri_build::AppManifest::new().commands(COMMANDS)))
        .expect("failed to run tauri-build");
}
