"""Register (or remove) the la-prep:// handler that starts the local server.

    python tools/install_launcher.py
    python tools/install_launcher.py --remove

A browser page cannot start a local program, so the deployed site opens
la-prep://start instead; Windows hands that to this handler, which runs
tools/serve.py. Everything is per-user (HKCU), no admin needed.
"""
import argparse
import os
import sys

try:
    import winreg
except ImportError:  # not Windows
    winreg = None

HERE = os.path.dirname(os.path.abspath(__file__))
SERVE = os.path.join(HERE, "serve.py")
KEY = r"Software\Classes\la-prep"


def pythonw():
    exe = sys.executable
    candidate = os.path.join(os.path.dirname(exe), "pythonw.exe")
    return candidate if os.path.exists(candidate) else exe


def install():
    if not winreg:
        raise SystemExit("只在 Windows 上可用")
    command = '"%s" "%s" --no-build' % (pythonw(), SERVE)
    with winreg.CreateKey(winreg.HKEY_CURRENT_USER, KEY) as key:
        winreg.SetValueEx(key, "", 0, winreg.REG_SZ, "URL:Listening Assistant Prep")
        winreg.SetValueEx(key, "URL Protocol", 0, winreg.REG_SZ, "")
    with winreg.CreateKey(winreg.HKEY_CURRENT_USER, KEY + r"\shell\open\command") as key:
        winreg.SetValueEx(key, "", 0, winreg.REG_SZ, command)
    print("已注册 la-prep:// ->", command)


def remove():
    if not winreg:
        raise SystemExit("只在 Windows 上可用")
    for path in (KEY + r"\shell\open\command", KEY + r"\shell\open", KEY + r"\shell",
                 KEY + r"\DefaultIcon", KEY):
        try:
            winreg.DeleteKey(winreg.HKEY_CURRENT_USER, path)
        except FileNotFoundError:
            pass
        except OSError:
            pass
    print("已移除 la-prep://")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--remove", action="store_true")
    args = ap.parse_args()
    remove() if args.remove else install()


if __name__ == "__main__":
    main()
