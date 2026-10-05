from __future__ import annotations
import sys
import os
import subprocess
from typing import Optional

def pick_folder() -> Optional[str]:
    """Otwiera natywne okno wyboru folderu w systemie."""
    # 1. Natywne okno pywebview (dla aplikacji desktopowej)
    try:
        import webview
        if webview.windows and len(webview.windows) > 0:
            window = webview.windows[0]
            result = window.create_file_dialog(webview.FOLDER_DIALOG)
            if result:
                if isinstance(result, (list, tuple)) and len(result) > 0:
                    return os.path.abspath(result[0])
                elif isinstance(result, str):
                    return os.path.abspath(result)
            return None
    except Exception:
        pass

    # 2. PowerShell FolderBrowserDialog (fallback dla Windows)
    try:
        ps_cmd = (
            "Add-Type -AssemblyName System.Windows.Forms; "
            "$f = New-Object System.Windows.Forms.FolderBrowserDialog; "
            "$f.Description = 'Wybierz folder projektu'; "
            "if ($f.ShowDialog() -eq 'OK') { Write-Output $f.SelectedPath }"
        )
        res = subprocess.run(["powershell", "-NoProfile", "-Command", ps_cmd], capture_output=True, text=True, encoding="utf-8")
        out = res.stdout.strip()
        if out and os.path.exists(out):
            return os.path.abspath(out)
    except Exception:
        pass

    # 3. Tkinter fallback
    try:
        import tkinter as tk
        from tkinter import filedialog
        root = tk.Tk()
        root.withdraw()
        root.attributes("-topmost", True)
        path = filedialog.askdirectory(title="Wybierz folder projektu lokalnego")
        root.destroy()
        if path and os.path.exists(path):
            return os.path.abspath(path)
    except Exception:
        pass

    return None

if __name__ == "__main__":
    selected = pick_folder()
    if selected:
        print(selected)
        sys.exit(0)
    sys.exit(1)

