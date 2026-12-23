"""iOS StoreKit 2 JWS 서명 검증(app/utils/apple_jws.py) — 위조 영수증 거부.

가짜 루트·중간·잎 인증서 사슬을 만들어:
  - 그 가짜 루트를 신뢰하라고 넘기면 통과(검증 로직 자체가 맞는지)
  - 기본(Apple Root CA G3)으로는 거부
  - payload 를 바꾸거나 서명을 지우면 거부
DB 불필요.
"""
import base64
import datetime as dt
import json

import jwt
import pytest
from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.x509.oid import NameOID

from app.utils.apple_jws import AppleJWSError, verify_signed_payload, _load_root, ROOT_SHA256


def _cert(subject, issuer_name, pub, sign_key, ca, oid=None):
    now = dt.datetime.utcnow()
    b = (x509.CertificateBuilder()
         .subject_name(x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, subject)]))
         .issuer_name(x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, issuer_name)]))
         .public_key(pub).serial_number(x509.random_serial_number())
         .not_valid_before(now - dt.timedelta(days=1)).not_valid_after(now + dt.timedelta(days=30))
         .add_extension(x509.BasicConstraints(ca=ca, path_length=None), critical=True))
    if oid:
        b = b.add_extension(x509.UnrecognizedExtension(x509.ObjectIdentifier(oid), b'\x05\x00'), critical=False)
    return b.sign(sign_key, hashes.SHA256())


@pytest.fixture(scope='module')
def chain():
    rk, ik, lk = (ec.generate_private_key(ec.SECP256R1()) for _ in range(3))
    root = _cert('Fake Root', 'Fake Root', rk.public_key(), rk, True)
    inter = _cert('Fake WWDR', 'Fake Root', ik.public_key(), rk, True, '1.2.840.113635.100.6.2.1')
    leaf = _cert('Fake Leaf', 'Fake WWDR', lk.public_key(), ik, False, '1.2.840.113635.100.6.11.1')
    x5c = [base64.b64encode(c.public_bytes(serialization.Encoding.DER)).decode() for c in (leaf, inter, root)]
    return {'root': root, 'leaf_key': lk, 'x5c': x5c}


def _token(chain, payload):
    return jwt.encode(payload, chain['leaf_key'], algorithm='ES256', headers={'x5c': chain['x5c']})


PAYLOAD = {'transactionId': '1000', 'originalTransactionId': '1000', 'bundleId': 'com.ghmate.heyvoca',
           'productId': 'gem_10', 'quantity': 1, 'type': 'Consumable'}


def test_real_root_file_pinned():
    import hashlib
    root = _load_root()
    assert hashlib.sha256(root.public_bytes(serialization.Encoding.DER)).hexdigest() == ROOT_SHA256
    assert 'Apple Root CA - G3' in root.subject.rfc4514_string()


def test_valid_chain_passes_when_root_trusted(chain):
    assert verify_signed_payload(_token(chain, PAYLOAD), root=chain['root'])['transactionId'] == '1000'


def test_fake_chain_rejected_by_apple_root(chain):
    with pytest.raises(AppleJWSError):
        verify_signed_payload(_token(chain, PAYLOAD))


def test_tampered_payload_rejected(chain):
    tok = _token(chain, PAYLOAD)
    h, _, s = tok.split('.')
    forged = base64.urlsafe_b64encode(json.dumps(dict(PAYLOAD, quantity=99)).encode()).decode().rstrip('=')
    with pytest.raises(AppleJWSError):
        verify_signed_payload('.'.join([h, forged, s]), root=chain['root'])


def test_unsigned_and_garbage_rejected(chain):
    none_tok = jwt.encode(PAYLOAD, None, algorithm='none', headers={'x5c': chain['x5c']})
    for bad in (none_tok, 'a.b.c', 'not-a-jws', None):
        with pytest.raises(AppleJWSError):
            verify_signed_payload(bad, root=chain['root'])


def test_missing_chain_rejected(chain):
    tok = jwt.encode(PAYLOAD, chain['leaf_key'], algorithm='ES256')
    with pytest.raises(AppleJWSError):
        verify_signed_payload(tok, root=chain['root'])
