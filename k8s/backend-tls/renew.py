"""Renew Bonvoy's internal server certificate and reconcile the backend rollout."""
import base64
import json
import ssl
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.request import Request, urlopen

from cryptography import x509
from cryptography.exceptions import InvalidSignature
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.x509.oid import ExtendedKeyUsageOID, NameOID

DNS_NAME = "backend.bonvoy.svc"
SECRET = "/api/v1/namespaces/bonvoy/secrets/bonvoy-backend-tls"
BACKEND = "/apis/apps/v1/namespaces/bonvoy/deployments/backend"
ANNOTATION = "bonvoy.app/backend-tls-sha256"
RENEW_BEFORE = timedelta(days=30)
SA = Path("/var/run/secrets/kubernetes.io/serviceaccount")


def api(method, path, body=None):
    request = Request("https://kubernetes.default.svc" + path, method=method,
                      headers={"Authorization": "Bearer " + (SA / "token").read_text().strip(),
                               "Content-Type": "application/merge-patch+json"},
                      data=None if body is None else json.dumps(body).encode())
    context = ssl.create_default_context(cafile=str(SA / "ca.crt"))
    with urlopen(request, context=context, timeout=25) as response:
        return json.load(response)


def public_bytes(key):
    return key.public_bytes(serialization.Encoding.DER, serialization.PublicFormat.SubjectPublicKeyInfo)


def current_cert(data, ca, now):
    try:
        cert = x509.load_pem_x509_certificate(base64.b64decode(data["tls.crt"], validate=True))
        key = serialization.load_pem_private_key(base64.b64decode(data["tls.key"], validate=True), password=None)
        cert.verify_directly_issued_by(ca)
        dns = cert.extensions.get_extension_for_class(x509.SubjectAlternativeName).value
        if (DNS_NAME in dns.get_values_for_type(x509.DNSName)
                and cert.not_valid_before_utc <= now
                and cert.not_valid_after_utc - now >= RENEW_BEFORE
                and public_bytes(cert.public_key()) == public_bytes(key.public_key())):
            return cert
    except (KeyError, ValueError, TypeError, InvalidSignature, x509.ExtensionNotFound):
        pass
    return None


def issue(ca, ca_key, now):
    end = min(now + timedelta(days=90), ca.not_valid_after_utc)
    if ca.not_valid_before_utc > now or end - now <= RENEW_BEFORE:
        raise ValueError("Renew the internal CA before issuing a backend certificate")
    if not ca.extensions.get_extension_for_class(x509.BasicConstraints).value.ca:
        raise ValueError("The mounted certificate is not a CA")
    if public_bytes(ca.public_key()) != public_bytes(ca_key.public_key()):
        raise ValueError("The mounted CA key and certificate do not match")
    key = ec.generate_private_key(ec.SECP256R1())
    cert = (x509.CertificateBuilder()
            .subject_name(x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, DNS_NAME)]))
            .issuer_name(ca.subject).public_key(key.public_key()).serial_number(x509.random_serial_number())
            .not_valid_before(max(now - timedelta(minutes=5), ca.not_valid_before_utc)).not_valid_after(end)
            .add_extension(x509.BasicConstraints(ca=False, path_length=None), critical=True)
            .add_extension(x509.SubjectKeyIdentifier.from_public_key(key.public_key()), critical=False)
            .add_extension(x509.AuthorityKeyIdentifier.from_issuer_public_key(ca.public_key()), critical=False)
            .add_extension(x509.SubjectAlternativeName([x509.DNSName(DNS_NAME)]), critical=False)
            .add_extension(x509.ExtendedKeyUsage([ExtendedKeyUsageOID.SERVER_AUTH]), critical=False)
            .add_extension(x509.KeyUsage(digital_signature=True, content_commitment=False,
                           key_encipherment=False, data_encipherment=False, key_agreement=False,
                           key_cert_sign=False, crl_sign=False, encipher_only=None, decipher_only=None), critical=True)
            .sign(ca_key, hashes.SHA256()))
    fields = {"tls.crt": cert.public_bytes(serialization.Encoding.PEM),
              "tls.key": key.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8,
                                           serialization.NoEncryption())}
    return cert, {name: base64.b64encode(value).decode("ascii") for name, value in fields.items()}


def reconcile(request, ca, ca_key, now):
    secret = request("GET", SECRET)
    cert = current_cert(secret.get("data", {}), ca, now)
    if cert is None:
        cert, fields = issue(ca, ca_key, now)
        request("PATCH", SECRET, {"metadata": {"resourceVersion": secret["metadata"]["resourceVersion"]},
                                  "data": fields})
        print("Published renewed backend certificate")
    fingerprint = cert.fingerprint(hashes.SHA256()).hex()
    deployment = request("GET", BACKEND)
    meta = deployment["spec"]["template"]["metadata"]
    if meta.get("annotations", {}).get(ANNOTATION) != fingerprint:
        request("PATCH", BACKEND, {"metadata": {"resourceVersion": deployment["metadata"]["resourceVersion"]},
                                   "spec": {"template": {"metadata": {"annotations": {ANNOTATION: fingerprint}}}}})
        print("Requested backend rollout for current certificate")


if __name__ == "__main__":
    issuer = Path("/issuer")
    reconcile(api, x509.load_pem_x509_certificate((issuer / "tls.crt").read_bytes()),
              serialization.load_pem_private_key((issuer / "tls.key").read_bytes(), password=None),
              datetime.now(timezone.utc))
