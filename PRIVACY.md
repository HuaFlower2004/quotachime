# QuotaChime data handling

The plugin runs a local Node.js process using standard input and output. The server has no HTTP listener, startup hook, scheduled job, analytics or remote model client. The installed client can start the server when the plugin is enabled. Starting it does not process any user files.

The quota status tool reads the selected QuotaChime profile under the configured local data directory. It reports usage windows and forecasts without returning chat messages, credentials, profile paths or raw status payloads. Live polling is a separate CLI command that uses the signed-in Codex client. Claude usage needs a session started with the optional status line.

Your assistant may send tool arguments and results to its own service. Keep sensitive content on your device by using the standalone CLI with local files when necessary. The static demo runs in your browser. GitHub may log requests for hosted pages and downloads. The plugin sets no global preferences.

Uninstall through the host to remove the plugin. Removing the plugin leaves files you exported, optional local profiles and CLI checkpoints in place. For questions, open an issue with synthetic data at [the project repository](https://github.com/HuaFlower2004/quotachime/issues).
