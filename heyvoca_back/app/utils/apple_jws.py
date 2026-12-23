"""StoreKit 2 JWS(signedTransaction) 서명 검증.

예전에는 payload 만 base64 로 풀어 믿었다 — 위조한 payload 로 보석을 받을 수 있었다(2026-12 출시 점검).
이제 헤더 x5c 인증서 사슬을 Apple Root CA - G3(app/certs, SHA-256 지문 고정)까지 검증하고,
잎 인증서 공개키로 ES256 서명을 확인한 뒤에만 payload 를 돌려준다.
"""
import base64
import datetime as dt
import hashlib
import json
import os

import jwt
from cryptography import x509
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import ec

_ROOT_PATH = os.path.join(os.path.dirname(os.path.dirname(__file__)), 'certs', 'AppleRootCA-G3.cer')
ROOT_SHA256 = '63343abfb89a6a03ebb57e9b3f5fa7be7c4f5c756f3017b3a8c488c3653e9179'
# Apple 이 정한 확장 OID — 잎(App Store 영수증 서명)·중간(WWDR) 인증서
_OID_LEAF = x509.ObjectIdentifier('1.2.840.113635.100.6.11.1')
_OID_INTERMEDIATE = x509.ObjectIdentifier('1.2.840.113635.100.6.2.1')


class AppleJWSError(Exception):
    pass


def _load_root():
    with open(_ROOT_PATH, 'rb') as f:
        der = f.read()
    if hashlib.sha256(der).hexdigest() != ROOT_SHA256:
        raise AppleJWSError('Apple 루트 인증서 파일이 바뀌었습니다')
    return x509.load_der_x509_certificate(der)


def _b64(s):
    return base64.b64decode(s + '=' * (-len(s) % 4))


def _check_issued(child, parent):
    try:
        child.verify_directly_issued_by(parent)
    except Exception as e:  # noqa: BLE001
        raise AppleJWSError('인증서 사슬 서명이 맞지 않습니다: %s' % e)


def _check_time(cert, at):
    nb = cert.not_valid_before.replace(tzinfo=None)
    na = cert.not_valid_after.replace(tzinfo=None)
    if not (nb <= at <= na):
        raise AppleJWSError('인증서 유효 기간 밖입니다')


def _has_ext(cert, oid):
    try:
        cert.extensions.get_extension_for_oid(oid)
        return True
    except x509.ExtensionNotFound:
        return False


def verify_signed_payload(token, root=None, now=None):
    """검증된 payload(dict). 실패하면 AppleJWSError."""
    if not isinstance(token, str) or token.count('.') != 2:
        raise AppleJWSError('JWS 형식이 아닙니다')
    try:
        header = json.loads(_b64(token.split('.')[0].replace('-', '+').replace('_', '/')))
    except Exception:  # noqa: BLE001
        raise AppleJWSError('JWS 헤더를 읽을 수 없습니다')
    if header.get('alg') != 'ES256':
        raise AppleJWSError('지원하지 않는 서명 방식입니다')
    chain = header.get('x5c') or []
    if len(chain) < 3:
        raise AppleJWSError('인증서 사슬이 없습니다')
    try:
        leaf, inter, top = [x509.load_der_x509_certificate(_b64(c)) for c in chain[:3]]
    except Exception:  # noqa: BLE001
        raise AppleJWSError('인증서를 읽을 수 없습니다')
    root = root or _load_root()
    if top.public_bytes(serialization.Encoding.DER) != root.public_bytes(serialization.Encoding.DER):
        raise AppleJWSError('Apple 루트 인증서가 아닙니다')
    _check_issued(inter, root)
    _check_issued(leaf, inter)
    at = now or dt.datetime.utcnow()
    for c in (leaf, inter):
        _check_time(c, at)
    if not _has_ext(leaf, _OID_LEAF) or not _has_ext(inter, _OID_INTERMEDIATE):
        raise AppleJWSError('App Store 서명 인증서가 아닙니다')
    key = leaf.public_key()
    if not isinstance(key, ec.EllipticCurvePublicKey):
        raise AppleJWSError('잎 인증서 키 종류가 다릅니다')
    try:
        return jwt.decode(token, key=key, algorithms=['ES256'], options={'verify_aud': False})
    except jwt.PyJWTError as e:
        raise AppleJWSError('JWS 서명이 맞지 않습니다: %s' % e)

