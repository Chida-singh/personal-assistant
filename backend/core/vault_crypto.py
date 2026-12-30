"""Vault encryption helpers using PBKDF2-HMAC-SHA256 + Fernet (AES-128-CBC + HMAC)."""

import base64
import hashlib
import hmac
import os
import struct
import time
from typing import Optional, Tuple

from cryptography.fernet import Fernet, InvalidToken
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.kdf.pbkdf2 import PBKDF2HMAC

CHECK_PLAINTEXT = b"VAULT_OK"
ITERATIONS = 390_000


def generate_salt() -> bytes:
    return os.urandom(16)


def derive_fernet(master_password: str, salt: bytes) -> Fernet:
    kdf = PBKDF2HMAC(
        algorithm=hashes.SHA256(),
        length=32,
        salt=salt,
        iterations=ITERATIONS,
    )
    key = base64.urlsafe_b64encode(kdf.derive(master_password.encode("utf-8")))
    return Fernet(key)


def make_check_token(fernet: Fernet) -> str:
    return fernet.encrypt(CHECK_PLAINTEXT).decode("utf-8")


def verify_check_token(fernet: Fernet, check_token: str) -> bool:
    try:
        return fernet.decrypt(check_token.encode("utf-8")) == CHECK_PLAINTEXT
    except (InvalidToken, ValueError, TypeError):
        return False


def encrypt_str(fernet: Fernet, value: str) -> str:
    if not value:
        return ""
    return fernet.encrypt(value.encode("utf-8")).decode("utf-8")


def decrypt_str(fernet: Fernet, token: str) -> str:
    if not token:
        return ""
    try:
        return fernet.decrypt(token.encode("utf-8")).decode("utf-8")
    except (InvalidToken, ValueError, TypeError):
        # Fallback for any legacy plaintext value
        return token


def generate_totp(secret: str, period: int = 30, digits: int = 6) -> Optional[Tuple[str, int]]:
    """Generate an RFC 6238 TOTP code and seconds remaining from a Base32 secret."""
    if not secret:
        return None
    normalized = secret.strip().replace(" ", "").upper()
    if not normalized:
        return None
    padding = (-len(normalized)) % 8
    try:
        key = base64.b32decode(normalized + ("=" * padding), casefold=True)
    except Exception:
        return None

    now = int(time.time())
    counter = now // period
    remaining = period - (now % period)

    msg = struct.pack(">Q", counter)
    digest = hmac.new(key, msg, hashlib.sha1).digest()
    offset = digest[-1] & 0x0F
    code_int = (struct.unpack(">I", digest[offset:offset + 4])[0] & 0x7FFFFFFF) % (10 ** digits)
    return str(code_int).zfill(digits), remaining
