"""Issue a short-lived IP certificate and publish it to the nginx volume."""
import base64
import io
import json
import os
from pathlib import Path
import ssl
import subprocess
import tarfile
import time
import urllib.request

sa = Path("/var/run/secrets/kubernetes.io/serviceaccount")
url = "https://kubernetes.default.svc/api/v1/namespaces/bonvoy/secrets/bonvoy-ip-tls"
context = ssl.create_default_context(cafile=str(sa / "ca.crt"))

def api(method, payload=None):
    request = urllib.request.Request(url, method=method,
        headers={"Authorization": "Bearer " + (sa / "token").read_text(),
                 "Content-Type": "application/merge-patch+json"},
        data=None if payload is None else json.dumps(payload).encode())
    with urllib.request.urlopen(request, context=context, timeout=30) as response:
        return json.load(response)

secret = api("GET")
data = secret.get("data", {})
directory = Path("/etc/letsencrypt")
directory.mkdir(exist_ok=True)
if "tls.crt" in data:
    existing = Path("/tmp/current.pem")
    existing.write_bytes(base64.b64decode(data["tls.crt"]))
    if ssl.cert_time_to_seconds(ssl._ssl._test_decode_cert(str(existing))["notAfter"]) > time.time() + 3 * 86400:
        print("Certificate valid for more than three days")
        raise SystemExit(0)
if "account" in data:
    with tarfile.open(fileobj=io.BytesIO(base64.b64decode(data["account"]))) as archive:
        archive.extractall(directory, filter="data")
ip = os.environ["PUBLIC_IP"]
subprocess.run(["certbot", "certonly", "--standalone", "--http-01-port", "8080",
                "--preferred-profile", "shortlived", "--ip-address", ip, "--cert-name",
                "bonvoy", "--agree-tos", "--register-unsafely-without-email",
                "--non-interactive"], check=True)
archive_data = io.BytesIO()
with tarfile.open(fileobj=archive_data, mode="w:gz") as archive:
    archive.add(directory / "accounts", arcname="accounts")
live = directory / "live/bonvoy"
values = {"account": archive_data.getvalue(), "tls.crt": (live / "fullchain.pem").read_bytes(),
          "tls.key": (live / "privkey.pem").read_bytes()}
api("PATCH", {"metadata": {"resourceVersion": secret["metadata"]["resourceVersion"]},
              "data": {name: base64.b64encode(value).decode() for name, value in values.items()}})
print("Published certificate")
