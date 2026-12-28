"""Linux only. Keep the local Compose database reachable over a private
Unix socket while the entire test process tree has only loopback networking."""
import asyncio
import os
from pathlib import Path
import subprocess
import sys
import tempfile


async def pipe(reader, writer):
    try:
        while data := await reader.read(65536):
            writer.write(data)
            await writer.drain()
    except ConnectionError:
        pass
    finally:
        writer.close()


async def bridge(reader, writer, connect):
    upstream, downstream = await connect()
    await asyncio.gather(pipe(reader, downstream), pipe(upstream, writer))


async def main():
    if len(sys.argv) == 1:
        with tempfile.TemporaryDirectory() as directory:
            path = directory + "/database.sock"
            server = await asyncio.start_unix_server(
                lambda r, w: bridge(r, w, lambda: asyncio.open_connection("127.0.0.1", 5433)), path)
            async with server:
                child = await asyncio.create_subprocess_exec(
                    "unshare", "--user", "--map-root-user", "--net", sys.executable, __file__, path)
                return await child.wait()

    subprocess.run(["ip", "link", "set", "lo", "up"], check=True)
    interfaces = {line.split(":")[0].strip() for line in Path("/proc/net/dev").read_text().splitlines()[2:]}
    if interfaces != {"lo"}:
        raise RuntimeError("Loopback isolation unavailable")
    server = await asyncio.start_server(
        lambda r, w: bridge(r, w, lambda: asyncio.open_unix_connection(sys.argv[1])), "127.0.0.1", 5433)
    async with server:
        print("Network isolated · loopback only · local PostgreSQL on 5433", flush=True)
        env = dict(os.environ, MODEL_MODE="fixture", PAYMENTS_MODE="fixture",
                   NEXT_TELEMETRY_DISABLED="1", OPENAI_API_KEY="", RAZORPAY_KEY_ID="",
                   RAZORPAY_KEY_SECRET="", RAZORPAY_WEBHOOK_SECRET="")
        child = await asyncio.create_subprocess_exec("pnpm", "check", env=env)
        return await child.wait()


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
