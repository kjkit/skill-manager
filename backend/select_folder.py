import sys
import os

def pick_folder():
    try:
        import tkinter as tk
        from tkinter import filedialog
        root = tk.Tk()
        root.withdraw()
        root.attributes("-topmost", True)
        path = filedialog.askdirectory(title="Wybierz folder projektu lokalnego")
        root.destroy()
        if path:
            print(os.path.abspath(path))
            sys.exit(0)
    except Exception as e:
        pass

    try:
        import subprocess
        ps_cmd = "Add-Type -AssemblyName System.Windows.Forms; $f = New-Object System.Windows.Forms.FolderBrowserDialog; $f.Description = 'Wybierz folder projektu'; if ($f.ShowDialog() -eq 'OK') { Write-Output $f.SelectedPath }"
        res = subprocess.run(["powershell", "-NoProfile", "-Command", ps_cmd], capture_output=True, text=True, encoding="utf-8")
        out = res.stdout.strip()
        if out:
            print(os.path.abspath(out))
            sys.exit(0)
    except Exception:
        pass

    sys.exit(1)

if __name__ == "__main__":
    pick_folder()
