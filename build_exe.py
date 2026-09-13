"""
Compatibility proxy for scripts/build_exe.py.
Allows running 'python build_exe.py' from project root.
"""
import runpy
from pathlib import Path

if __name__ == "__main__":
    script_path = Path(__file__).resolve().parent / "scripts" / "build_exe.py"
    runpy.run_path(str(script_path), run_name="__main__")
