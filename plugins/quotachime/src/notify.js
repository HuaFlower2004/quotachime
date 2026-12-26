import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
const run = promisify(execFile);

// Alert text is data, never PowerShell or AppleScript source.
const windowsScript = String.raw`
$ErrorActionPreference='Stop'
[Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType=WindowsRuntime] | Out-Null
[Windows.UI.Notifications.ToastNotification, Windows.UI.Notifications, ContentType=WindowsRuntime] | Out-Null
[Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom.XmlDocument, ContentType=WindowsRuntime] | Out-Null
$doc=New-Object Windows.Data.Xml.Dom.XmlDocument
$doc.LoadXml('<toast><visual><binding template="ToastGeneric"><text>QuotaChime</text><text></text></binding></visual></toast>')
$doc.GetElementsByTagName('text').Item(1).InnerText=$env:QUOTACHIME_NOTICE
$note=[Windows.UI.Notifications.ToastNotification]::new($doc)
$appId='{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\WindowsPowerShell\v1.0\powershell.exe'
$notifier=[Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier($appId)
$notifier.Show($note)
`;
export async function notify(text) {
  const opts = { timeout: 8000, windowsHide: true };
  try {
    if (process.platform === 'win32')
      await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', windowsScript], {
        ...opts,
        env: { ...process.env, QUOTACHIME_NOTICE: text },
      });
    else if (process.platform === 'darwin')
      await run(
        'osascript',
        [
          '-e',
          'on run argv',
          '-e',
          'display notification (item 1 of argv) with title "QuotaChime"',
          '-e',
          'end run',
          text,
        ],
        opts,
      );
    else await run('notify-send', ['QuotaChime', text], opts);
    return true;
  } catch {
    return false;
  }
}
export function openDashboard(port) {
  const url = 'http://127.0.0.1:' + port + '/';
  const cmd =
    process.platform === 'win32'
      ? 'rundll32.exe'
      : process.platform === 'darwin'
        ? 'open'
        : 'xdg-open';
  execFile(
    cmd,
    process.platform === 'win32' ? ['url.dll,FileProtocolHandler', url] : [url],
    { windowsHide: true },
    (e) => {
      if (e) console.error('Open ' + url + ' in your browser.');
    },
  );
}
