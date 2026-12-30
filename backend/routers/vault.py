import os
from typing import Optional

from cryptography.fernet import Fernet
from fastapi import APIRouter, Depends, Header, HTTPException
from pydantic import BaseModel
from sqlmodel import Session, select

from ..core.database import get_session
from ..core.models import VaultConfig, VaultItem
from ..core.vault_crypto import (
    decrypt_str,
    derive_fernet,
    encrypt_str,
    generate_salt,
    generate_totp,
    make_check_token,
    verify_check_token,
)

router = APIRouter(prefix="/api/vault", tags=["vault"])


class VaultPasswordIn(BaseModel):
    master_password: str


class VaultEntryIn(BaseModel):
    service: str
    username: str = ""
    password: str = ""
    url: str = ""
    notes: str = ""
    totp_secret: str = ""


def _get_config(session: Session) -> Optional[VaultConfig]:
    return session.exec(select(VaultConfig).where(VaultConfig.id == 1)).first()


def _env_vault_key() -> str:
    return os.getenv("VAULT_MASTER_PASSWORD", "").strip()


def _require_fernet(
    x_vault_key: Optional[str] = Header(default=None),
    session: Session = Depends(get_session),
) -> Fernet:
    config = _get_config(session)
    if not config:
        raise HTTPException(409, "Vault master password is not set up yet")
    key = (x_vault_key or "").strip() or _env_vault_key()
    if not key:
        raise HTTPException(403, "Vault is locked. Provide X-Vault-Key header.")
    fernet = derive_fernet(key, bytes.fromhex(config.salt))
    if not verify_check_token(fernet, config.check_token):
        raise HTTPException(403, "Incorrect master password")
    return fernet


def _serialize_item(item: VaultItem, fernet: Fernet) -> dict:
    totp_secret = decrypt_str(fernet, item.totp_secret or "")
    totp = generate_totp(totp_secret) if totp_secret else None
    return {
        "id": item.id,
        "service": item.service,
        "username": decrypt_str(fernet, item.username),
        "password": decrypt_str(fernet, item.password),
        "url": item.url,
        "notes": decrypt_str(fernet, item.notes),
        "totp_secret": totp_secret,
        "totp_code": totp[0] if totp else None,
        "totp_remaining": totp[1] if totp else None,
        "created_at": item.created_at.isoformat() if item.created_at else None,
    }


@router.get("/status")
def vault_status(session: Session = Depends(get_session)):
    config = _get_config(session)
    env_unlocked = False
    if config:
        env_key = _env_vault_key()
        if env_key:
            try:
                fernet = derive_fernet(env_key, bytes.fromhex(config.salt))
                env_unlocked = verify_check_token(fernet, config.check_token)
            except Exception:
                env_unlocked = False
    return {"initialized": config is not None, "env_unlocked": env_unlocked}


@router.post("/setup", status_code=201)
def setup_vault(body: VaultPasswordIn, session: Session = Depends(get_session)):
    if _get_config(session):
        raise HTTPException(409, "Vault is already set up")
    if len(body.master_password) < 4:
        raise HTTPException(400, "Master password must be at least 4 characters")

    salt = generate_salt()
    fernet = derive_fernet(body.master_password, salt)
    config = VaultConfig(
        id=1,
        salt=salt.hex(),
        check_token=make_check_token(fernet),
    )
    session.add(config)

    # Encrypt any existing plaintext entries
    for item in session.exec(select(VaultItem)).all():
        item.username = encrypt_str(fernet, item.username)
        item.password = encrypt_str(fernet, item.password)
        item.notes = encrypt_str(fernet, item.notes)
        session.add(item)

    session.commit()
    return {"message": "Vault encryption enabled"}


@router.post("/unlock")
def unlock_vault(body: VaultPasswordIn, session: Session = Depends(get_session)):
    config = _get_config(session)
    if not config:
        raise HTTPException(409, "Vault is not set up yet")
    fernet = derive_fernet(body.master_password, bytes.fromhex(config.salt))
    if not verify_check_token(fernet, config.check_token):
        raise HTTPException(403, "Incorrect master password")
    return {"unlocked": True}


@router.get("")
def list_entries(
    fernet: Fernet = Depends(_require_fernet),
    session: Session = Depends(get_session),
):
    entries = session.exec(select(VaultItem)).all()
    return [_serialize_item(e, fernet) for e in entries]


@router.post("", status_code=201)
def create_entry(
    entry: VaultEntryIn,
    fernet: Fernet = Depends(_require_fernet),
    session: Session = Depends(get_session),
):
    item = VaultItem(
        service=entry.service,
        username=encrypt_str(fernet, entry.username),
        password=encrypt_str(fernet, entry.password),
        url=entry.url,
        notes=encrypt_str(fernet, entry.notes),
        totp_secret=encrypt_str(fernet, entry.totp_secret.strip()),
    )
    session.add(item)
    session.commit()
    session.refresh(item)
    return {"message": "Entry added", "entry": _serialize_item(item, fernet)}


@router.put("/{entry_id}")
def update_entry(
    entry_id: str,
    entry: VaultEntryIn,
    fernet: Fernet = Depends(_require_fernet),
    session: Session = Depends(get_session),
):
    item = session.exec(select(VaultItem).where(VaultItem.id == entry_id)).first()
    if not item:
        raise HTTPException(404, "Entry not found")
    item.service = entry.service
    item.username = encrypt_str(fernet, entry.username)
    item.password = encrypt_str(fernet, entry.password)
    item.url = entry.url
    item.notes = encrypt_str(fernet, entry.notes)
    item.totp_secret = encrypt_str(fernet, entry.totp_secret.strip())
    session.add(item)
    session.commit()
    session.refresh(item)
    return {"message": "Entry updated", "entry": _serialize_item(item, fernet)}


@router.get("/{entry_id}/totp")
def get_entry_totp(
    entry_id: str,
    fernet: Fernet = Depends(_require_fernet),
    session: Session = Depends(get_session),
):
    item = session.exec(select(VaultItem).where(VaultItem.id == entry_id)).first()
    if not item:
        raise HTTPException(404, "Entry not found")
    secret = decrypt_str(fernet, item.totp_secret or "")
    totp = generate_totp(secret)
    if not totp:
        raise HTTPException(400, "No valid TOTP secret configured for this entry")
    return {"code": totp[0], "remaining": totp[1]}


@router.delete("/{entry_id}")
def delete_entry(
    entry_id: str,
    fernet: Fernet = Depends(_require_fernet),
    session: Session = Depends(get_session),
):
    item = session.exec(select(VaultItem).where(VaultItem.id == entry_id)).first()
    if not item:
        raise HTTPException(404, "Entry not found")
    session.delete(item)
    session.commit()
    return {"message": "Entry deleted"}
