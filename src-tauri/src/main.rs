#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod media;
use std::fs;
use std::io;
use std::path::PathBuf;
use std::sync::atomic::{AtomicU32, Ordering};
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::{Manager, WebviewUrl, WebviewWindowBuilder};
use tauri::webview::NewWindowResponse;

static PRINT_WINDOW: AtomicU32 = AtomicU32::new(0);

fn portable_root() -> Option<PathBuf> {
    let root = std::env::current_exe().ok()?.parent().map(PathBuf::from)?;
    if std::env::args_os().any(|arg| arg == "--portable") || root.join("portable.marker").is_file() {
        return Some(root);
    }
    None
}

fn writable_profile(folder: PathBuf) -> io::Result<PathBuf> {
    fs::create_dir_all(&folder)?;
    let now = SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().as_nanos();
    let probe = folder.join(format!(".vzlet-write-{}-{now}", std::process::id()));
    drop(fs::OpenOptions::new().create_new(true).write(true).open(&probe)?);
    fs::remove_file(probe)?;
    Ok(folder)
}

#[cfg(windows)]
fn choose_profile() -> io::Result<PathBuf> {
    use std::os::windows::process::CommandExt;
    let dialog = r#"
        Add-Type -AssemblyName System.Windows.Forms
        [Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
        $picker = New-Object System.Windows.Forms.FolderBrowserDialog
        $picker.Description = 'Флешка защищена от записи. Выберите папку для данных ВЗЛЁТ LAB.'
        if ($picker.ShowDialog() -eq 'OK') { [Console]::Write($picker.SelectedPath) }
    "#;
    let result = std::process::Command::new("powershell.exe")
        .args(["-NoProfile", "-STA", "-Command", dialog])
        .creation_flags(0x08000000)
        .output()?;
    let selected = String::from_utf8_lossy(&result.stdout);
    if !result.status.success() || selected.trim().is_empty() {
        return Err(io::Error::new(io::ErrorKind::Interrupted, "Папка данных не выбрана."));
    }
    writable_profile(PathBuf::from(selected.trim()).join("VZLET-Profile"))
}

fn main() {
    let portable = portable_root();
    if let Some(folder) = portable.as_ref() {
        let runtime = folder.join("WebView2");
        if runtime.join("msedgewebview2.exe").is_file() {
            std::env::set_var("WEBVIEW2_BROWSER_EXECUTABLE_FOLDER", &runtime);
        }
    }
    tauri::Builder::default()
        .setup(move |app| {
            let app_handle = app.handle().clone();
            let mut window = WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
                .title("ВЗЛЁТ LAB")
                .disable_drag_drop_handler()
                .on_web_resource_request(media::serve_mp4)
                .on_new_window(move |url, features| {
                    if url.as_str() != "about:blank" {
                        return NewWindowResponse::Allow;
                    }
                    let label = format!("print-{}", PRINT_WINDOW.fetch_add(1, Ordering::Relaxed));
                    match WebviewWindowBuilder::new(&app_handle, label, WebviewUrl::External(url))
                        .window_features(features)
                        .title("ВЗЛЁТ LAB · Печать")
                        .build()
                    {
                        Ok(window) => NewWindowResponse::Create { window },
                        Err(_) => NewWindowResponse::Deny,
                    }
                })
                .inner_size(1280.0, 800.0)
                .min_inner_size(380.0, 480.0);
            let data = match portable.as_ref() {
                #[cfg(windows)]
                Some(root) => writable_profile(root.join("Profile")).or_else(|_| choose_profile())?,
                #[cfg(not(windows))]
                Some(root) => writable_profile(root.join("Profile"))?,
                None => writable_profile(app.path().app_local_data_dir()?.join("WebView"))?,
            };
            window = window.data_directory(data);
            window.build()?;
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("Не удалось запустить ВЗЛЁТ LAB. Проверьте WebView2 и доступ к папке данных.");
}
