"""Local image only. Synthetic credentials and TLS live for one isolated test."""
import json
import os
import secrets
import subprocess
import tempfile
import time
from pathlib import Path

image = "trinetra:private-local"
network = "trinetra-" + secrets.token_hex(8)
database = network + "-db"
server = network + "-web"
password = secrets.token_hex(32)
session = secrets.token_hex(32)
env = dict(os.environ, POSTGRES_PASSWORD=password, SESSION_SECRET=session,
           DATABASE_URL=f"postgresql://postgres:{password}@db.internal/trinetra_staging")


def require(ok, label):
    if not ok:
        raise SystemExit("FAILED " + label)


def docker(*args, success=True):
    result = subprocess.run(["docker", *args], env=env, capture_output=True, timeout=100)
    require((result.returncode == 0) == success, "docker " + args[0])
    output = result.stdout + result.stderr
    require(not any(secret.encode() in output for secret in (password, session)), "sensitive output")
    return result.stdout.decode().strip()


def wait(check, label):
    for _ in range(60):
        if check():
            return
        time.sleep(.5)
    raise SystemExit("Timeout " + label)


def http(path, method="GET"):
    js = """fetch('http://127.0.0.1:8891'+process.argv[1],{method:process.argv[2],redirect:'manual',
        headers:{'x-forwarded-for':'127.0.0.1','x-user':'ignored'}})
        .then(async r=>console.log(r.status+':'+await r.text())).catch(()=>console.log('starting'))"""
    return docker("exec", server, "node", "-e", js, path, method)


def run(folder):
    cert, key = folder/"ca.crt", folder/"server.key"
    subprocess.run(["openssl", "req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "1",
                    "-subj", "/CN=db.internal", "-addext", "subjectAltName=DNS:db.internal",
                    "-keyout", key, "-out", cert], check=True, capture_output=True)
    cert.chmod(0o644)
    common = ["run", "--pull=never", "--network", network]
    docker(*common, "-d", "--name", database, "--network-alias", "db.internal",
           "--tmpfs", "/var/lib/postgresql/data", "-e", "POSTGRES_PASSWORD",
           "-e", "POSTGRES_DB=trinetra_staging", "-v", f"{folder}:/tls:ro", "postgres:16",
           "sh", "-ec", """install -o postgres -m 600 /tls/server.key /tmp/server.key
           cp /tls/ca.crt /tmp/db.crt
           exec docker-entrypoint.sh postgres -c ssl=on -c ssl_cert_file=/tmp/db.crt -c ssl_key_file=/tmp/server.key""")
    wait(lambda: docker("exec", database, "sh", "-c",
                        "pg_isready -h 127.0.0.1 -U postgres -q && echo ready || true") == "ready", "database")
    app = [*common, "-e", "DATABASE_URL", "-e", "SESSION_SECRET", "-e", "APP_ORIGIN=https://web.internal",
           "-e", "NODE_EXTRA_CA_CERTS=/ca.crt", "-v", f"{cert}:/ca.crt:ro"]
    for bad in ["ENABLE_DEMO_SIGN_IN=true", "ENABLE_DEMO_CONTROLS=true", "CLOCK_MODE=fixture", "APP_ENV=test"]:
        result = docker(*app, "--rm", "-e", bad, image, "web", success=False)
        require("STAGING_CHECK_FAILED" in result, "invalid config")
    print("PASS hosted config refused", flush=True)
    docker(*app, "-d", "--name", server, "-e", "PORT=8891", "-e", "K_SERVICE=private", image, "web")
    require(docker("exec", server, "id", "-u") != "0", "non-root")
    wait(lambda: http("/api/health") == '200:{"status":"ok"}', "health")
    require(http("/api/ready") == '503:{"status":"unavailable"}', "missing migrations")
    for path in ["/", "/demo", "/learn", "/ops", "/api/inbox", "/api/health?extra=1"]:
        require(http(path) == "404:", "private gate")
    for path in ["/api/demo/runs", "/api/demo/runs/1/faults", "/auth/sign-in", "/api/cases"]:
        require(http(path, "POST") == "404:", "mutation gate")
    print("PASS non-root on configured port, health 200, unmigrated 503, private routes 404", flush=True)
    for _ in range(2):
        require('"event":"migration"' in docker(*app, "--rm", image, "migrate"), "migration")
    require(http("/api/ready") == '200:{"status":"ready"}', "migrated readiness")
    for _ in range(2):
        lines = docker(*app, "--rm", "-e", "CLOUD_RUN_JOB=drain", image, "worker").splitlines()
        events = [json.loads(line)["event"] for line in lines]
        require("heartbeat" in events and "drain" in events, "worker telemetry")
    print("PASS TLS, repeat migration, readiness 200, two empty drains", flush=True)
    docker("stop", "-t", "10", database)
    require(http("/api/ready") == '503:{"status":"unavailable"}', "database down")
    require(http("/api/health") == '200:{"status":"ok"}', "live during outage")
    docker("stop", "-t", "10", server)
    require(docker("inspect", "-f", "{{.State.ExitCode}}", server) == "0", "graceful exit")
    logs = docker("logs", server)
    require('"outcome":"stopped"' in logs and '"event":"ready"' in logs, "shutdown and probe logs")
    print("PASS outage 503, liveness 200, SIGTERM exit 0, no runtime secrets in logs")


with tempfile.TemporaryDirectory() as work:
    docker("network", "create", "--internal", network)
    try:
        run(Path(work))
    finally:
        # Only the randomly named resources created for this invocation.
        for name in [server, database]:
            subprocess.run(["docker", "rm", "-fv", name], capture_output=True)
        docker("network", "rm", network)
