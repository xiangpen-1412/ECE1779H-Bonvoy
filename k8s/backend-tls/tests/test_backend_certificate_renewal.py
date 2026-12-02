import base64
import sys
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest.mock import Mock

from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import rsa
from cryptography.x509.oid import ExtendedKeyUsageOID, NameOID

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import renew


class RenewalTest(unittest.TestCase):
    def setUp(self):
        self.now = datetime(2026, 12, 2, tzinfo=timezone.utc)
        self.key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
        name = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, "Test internal CA")])
        self.ca = (x509.CertificateBuilder().issuer_name(name).subject_name(name)
                   .public_key(self.key.public_key()).serial_number(1)
                   .not_valid_before(self.now - timedelta(days=1)).not_valid_after(self.now + timedelta(days=365))
                   .add_extension(x509.BasicConstraints(ca=True, path_length=0), critical=True)
                   .sign(self.key, hashes.SHA256()))
        self.deployment = {"metadata":{"resourceVersion":"52"}, "spec":{"template":{"metadata":{"annotations":{"existing":"preserved"}}}}}
        self.secret = {"metadata":{"resourceVersion":"31"}, "data":{}}
        self.api = Mock(side_effect=self.respond)
        self.fail_rollout = False

    def respond(self, method, path, body=None):
        obj = {renew.SECRET:self.secret, renew.BACKEND:self.deployment}[path]
        if method == "GET":
            return obj
        self.assertEqual(method, "PATCH")
        self.assertEqual(body["metadata"]["resourceVersion"], obj["metadata"]["resourceVersion"])
        if path == renew.SECRET:
            self.assertEqual(set(body["data"]), {"tls.key", "tls.crt"})
            obj["data"].update(body["data"])
        else:
            if self.fail_rollout:
                raise OSError("temporary deployment API failure")
            obj["spec"]["template"]["metadata"]["annotations"].update(body["spec"]["template"]["metadata"]["annotations"])
        obj["metadata"]["resourceVersion"] = str(int(obj["metadata"]["resourceVersion"]) + 1)
        return obj

    def run_at(self, now):
        renew.reconcile(self.api, self.ca, self.key, now)

    def test_issue_idempotent_and_renew_before_expiry(self):
        self.run_at(self.now)
        raw = self.secret["data"]["tls.crt"]
        cert = x509.load_pem_x509_certificate(base64.b64decode(raw))
        cert.verify_directly_issued_by(self.ca)
        self.assertIn(ExtendedKeyUsageOID.SERVER_AUTH, cert.extensions.get_extension_for_class(x509.ExtendedKeyUsage).value)
        self.assertEqual(cert.extensions.get_extension_for_class(x509.SubjectAlternativeName).value.get_values_for_type(x509.DNSName), [renew.DNS_NAME])
        self.assertEqual(cert.not_valid_after_utc, self.now + timedelta(days=90))
        annotations = self.deployment["spec"]["template"]["metadata"]["annotations"]
        self.assertEqual(annotations[renew.ANNOTATION], cert.fingerprint(hashes.SHA256()).hex())
        self.assertEqual(annotations["existing"], "preserved")
        self.api.reset_mock()
        self.run_at(self.now + timedelta(days=60))
        self.assertEqual([c.args[0] for c in self.api.call_args_list], ["GET","GET"])
        self.run_at(self.now + timedelta(days=60, seconds=1))
        self.assertNotEqual(raw, self.secret["data"]["tls.crt"])
        self.assertNotEqual(annotations[renew.ANNOTATION], cert.fingerprint(hashes.SHA256()).hex())

    def test_retry_after_failed_rollout_keeps_published_key(self):
        self.fail_rollout = True
        with self.assertRaises(OSError):
            self.run_at(self.now)
        data = self.secret["data"].copy()
        self.fail_rollout = False
        self.api.reset_mock()
        self.run_at(self.now)
        self.assertEqual(self.secret["data"], data)
        self.assertEqual([c.args[:2] for c in self.api.call_args_list],
                         [("GET",renew.SECRET), ("GET",renew.BACKEND), ("PATCH",renew.BACKEND)])

    def test_bad_secret_and_ca_nearing_expiry(self):
        self.secret["data"] = {"tls.crt":"broken!", "tls.key":""}
        self.run_at(self.now)
        self.assertIsNotNone(renew.current_cert(self.secret["data"], self.ca, self.now))
        key = serialization.load_pem_private_key(base64.b64decode(self.secret["data"]["tls.key"]),password=None)
        with self.assertRaisesRegex(ValueError, "do not match"):
            renew.issue(self.ca, key, self.now)
        with self.assertRaisesRegex(ValueError, "Renew the internal CA"):
            self.run_at(self.now + timedelta(days=340))


if __name__ == "__main__":
    unittest.main()
