"""
run.py — Windows-friendly launcher.
Suppresses the harmless CancelledError/KeyboardInterrupt on Ctrl+C.

Usage:  python run.py
"""
from dotenv import load_dotenv
load_dotenv()

import sys
import uvicorn

if __name__ == "__main__":
    try:
        uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=True, log_level="info")
    except KeyboardInterrupt:
        print("\nServer stopped.")
        sys.exit(0)
