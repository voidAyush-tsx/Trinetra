"""Check working copies of tracked files and local image output. Never print matches."""
import os
import re
import subprocess
import sys
import tarfile
from pathlib import Path
from urllib.parse import urlsplit, unquote

keys = {"SESSION_SECRET", "POSTGRES_PASSWORD", "RAZORPAY_KEY_SECRET", "RAZORPAY_WEBHOOK_SECRET",
        "RAZORPAY_KEY_ID", "OPENAI_API_KEY", "DATABASE_URL", "TEST_DATABASE_URL"}
known = set()


def remember(key, value):
    if key not in keys or not value:
        return
    if key.endswith("DATABASE_URL"):
        value = unquote(urlsplit(value).password or "")
    if len(value) >= 8 and "${" not in value:
        known.add(value.encode())


for name in keys:
    remember(name, os.getenv(name))
for path in Path(".").glob(".env*"):
    if path.name == ".env.example" or not path.is_file():
        continue
    for line in path.read_text().splitlines():
        k, _, v = line.partition("=")
        remember(k.strip(), v.strip().strip("\"'"))

patterns = re.compile(rb"-----BEGIN (?:RSA |OPENSSH |EC )?PRIVATE KEY-----|"
                      rb"\bsk-(?:proj-)?[A-Za-z0-9_-]{32,}|\brzp_live_[A-Za-z0-9]{12,}|"
                      rb"\b(?:AKIA|ASIA)[A-Z0-9]{16}\b|\bgh[pousr]_[A-Za-z0-9]{36,}|"
                      rb"postgres(?:ql)?://[^\s/:]+:[\w%+.-]{12,}@")
hits = total = 0


def check(name, data):
    global hits, total
    total += 1
    file = Path(name)
    if ((file.name.startswith(".env") and file.name != ".env.example") or
        file.suffix in {".pem", ".key", ".p12"} or patterns.search(data) or
        any(value in data for value in known)):
        hits += 1


for filename in subprocess.check_output(["git", "ls-files", "-z"]).split(b"\0"):
    if filename:
        file = Path(os.fsdecode(filename))
        if file.is_file() and not file.is_symlink():
            check(file, file.read_bytes())
print("Working tree matches", hits, "files checked", total)
if "--image" in sys.argv:
    image = "trinetra:private-local"
    check("history", subprocess.check_output(["docker", "history", "--no-trunc", image]))
    check("manifest", subprocess.check_output(["docker", "image", "inspect", image]))
    container = subprocess.check_output(["docker", "create", "--pull=never", "--network", "none", image]).decode().strip()
    built = 0
    try:
        with subprocess.Popen(["docker", "export", container], stdout=subprocess.PIPE) as proc:
            with tarfile.open(fileobj=proc.stdout, mode="r|") as archive:
                for item in archive:
                    if item.isfile() and item.name.startswith("app/"):
                        built += item.name.startswith("app/.next/")
                        data = archive.extractfile(item).read()
                        if item.name.startswith("app/node_modules/"):
                            # Vendored test vectors can include sample key blocks.
                            hits += int(any(value in data for value in known))
                        else:
                            check(item.name, data)
            if proc.wait() or not built:
                raise SystemExit("Incomplete image export")
    finally:
        subprocess.run(["docker", "rm", container], check=True, stdout=subprocess.DEVNULL)
    print("Next build files", built, "total matches including image", hits)
sys.exit(1 if hits else 0)
