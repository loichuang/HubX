use std::process::Command;

use tauri::webview::NewWindowResponse;
use tauri::WebviewWindowBuilder;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  tauri::Builder::default()
    .setup(|app| {
      if cfg!(debug_assertions) {
        app.handle().plugin(
          tauri_plugin_log::Builder::default()
            .level(log::LevelFilter::Info)
            .build(),
        )?;
      }

      // The window is described in tauri.conf.json ("create": false) and built here, to add
      // what the file cannot say: where a link asking for a new window goes. A web view opens
      // no window of its own, so a link of a mail or "Open in Gmail" did nothing in the app.
      // Each one goes to the default browser instead, and HubX never shows an outside page.
      let config = app.config().app.windows[0].clone();
      WebviewWindowBuilder::from_config(app, &config)?
        .on_new_window(|url, _features| {
          // Web pages and mail addresses only: a link of a mail must never open a file
          // of the Mac (file:) or start another app through its own scheme.
          if matches!(url.scheme(), "http" | "https" | "mailto") {
            // "open" hands the address to macOS, which picks the default browser or mail app.
            // One argument, no shell: nothing in the address is ever run as a command.
            if let Err(error) = Command::new("open").arg(url.as_str()).spawn() {
              log::error!("could not open {url}: {error}");
            }
          }
          NewWindowResponse::Deny
        })
        .build()?;
      Ok(())
    })
    .run(tauri::generate_context!())
    .expect("error while building tauri application");
}
