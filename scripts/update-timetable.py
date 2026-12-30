"""無料で公開されているGTFSを取得し、アプリ用の駅間時刻を更新する。"""
import subprocess
import sys
import tempfile
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
URL = "https://mkuran.pl/gtfs/tokyo/rail.zip"
MAX_BYTES = 50 * 1024 * 1024

with tempfile.TemporaryDirectory(prefix="yamanote-timetable-") as directory:
    path = Path(directory) / "rail.zip"
    request = urllib.request.Request(URL, headers={"User-Agent": "Mozilla/5.0 (compatible; YamanoteEscape/1.0)"})
    with urllib.request.urlopen(request, timeout=60) as response, path.open("wb") as target:
        total = 0
        while chunk := response.read(1024 * 1024):
            total += len(chunk)
            if total > MAX_BYTES:
                raise ValueError("時刻データのサイズが上限を超えています")
            target.write(chunk)
    subprocess.run([sys.executable, str(ROOT / "scripts/timetable.py"), str(path)], cwd=ROOT, check=True)
