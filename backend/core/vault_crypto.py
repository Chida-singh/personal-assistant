"""Vault encryption helpers using PBKDF2-HMAC-SHA256 + Fernet (AES-128-CBC + HMAC)."""

import base64
import os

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
