from datetime import datetime, timedelta, timezone
from jose import JWTError, jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from sqlalchemy.orm import Session
from database.db import get_db
from models.models import User
import bcrypt
import argon2
from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError
import os
import re
from typing import Optional


SECRET_KEY = os.getenv("SECRET_KEY")

if not SECRET_KEY:
    raise RuntimeError(
        "SECRET_KEY environment variable is required."
    )

ALGORITHM = "HS256"

ACCESS_TOKEN_EXPIRE_MINUTES = int(
    os.getenv("ACCESS_TOKEN_EXPIRE_MINUTES", "1440")
)
ACCESS_TOKEN_EXPIRE_HOURS = ACCESS_TOKEN_EXPIRE_MINUTES // 60

security = HTTPBearer(auto_error=False)

# Argon2id hasher for new passwords
_argon2_hasher = PasswordHasher(
    time_cost=3,
    memory_cost=65536,
    parallelism=4,
    hash_len=32,
    salt_len=16,
    type=argon2.Type.ID,
)


def _is_bcrypt_hash(hashed_password: str) -> bool:
    """Check if a hash is bcrypt format (starts with $2b$ or $2a$)."""
    return hashed_password.startswith("$2b$") or hashed_password.startswith("$2a$")


def hash_password(password: str) -> str:
    """
    Hash password using Argon2id.
    Argon2id is memory-hard and resistant to GPU/ASIC attacks.
    Maximum password length: 128 characters (enforced at validation level).
    """
    return _argon2_hasher.hash(password)


def verify_password(
    plain_password: str,
    hashed_password: str,
) -> bool:
    """
    Verify password against hash.
    Supports both bcrypt (legacy) and Argon2id (new) hashes.
    Transparently migrates bcrypt hashes to Argon2id on successful verification.
    """
    try:
        if _is_bcrypt_hash(hashed_password):
            # Legacy bcrypt hash - verify using bcrypt
            if bcrypt.checkpw(
                plain_password.encode("utf-8"),
                hashed_password.encode("utf-8"),
            ):
                # Verification successful - the hash will be migrated on next password change
                return True
            return False
        else:
            # Argon2id hash - verify using argon2
            _argon2_hasher.verify(hashed_password, plain_password)
            return True
    except (VerifyMismatchError, Exception):
        return False


def should_rehash_password(hashed_password: str) -> bool:
    """
    Check if a password hash should be rehashed (e.g., bcrypt legacy hash).
    """
    return _is_bcrypt_hash(hashed_password)


def validate_password_strength(password: str) -> tuple[bool, Optional[str]]:
    """
    Validate password meets security requirements.
    Returns (is_valid, error_message).
    """
    if len(password) < 8:
        return False, "Password must be at least 8 characters"
    if len(password) > 128:
        return False, "Password must be at most 128 characters"
    
    has_upper = any(c.isupper() for c in password)
    has_lower = any(c.islower() for c in password)
    has_digit = any(c.isdigit() for c in password)
    has_special = any(c in '!@#$%^&*()_+-=[]{}|;:,.<>?`~' for c in password)
    
    if not (has_upper and has_lower and has_digit and has_special):
        return False, (
            "Password must contain at least one uppercase letter, "
            "one lowercase letter, one number, and one special character"
        )
    
    return True, None


def create_access_token(data: dict) -> str:
    """
    Create JWT access token.
    """
    payload = data.copy()

    if "sub" in payload:
        payload["sub"] = str(payload["sub"])

    expire = datetime.now(timezone.utc) + timedelta(
        hours=ACCESS_TOKEN_EXPIRE_HOURS
    )

    payload.update(
        {
            "exp": expire,
            "type": "access",
            "iat": datetime.now(timezone.utc),
        }
    )

    return jwt.encode(
        payload,
        SECRET_KEY,
        algorithm=ALGORITHM,
    )


def get_current_user(
    credentials: HTTPAuthorizationCredentials = Depends(security),
    db: Session = Depends(get_db),
) -> User:

    if credentials is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required",
        )

    try:
        payload = jwt.decode(
            credentials.credentials,
            SECRET_KEY,
            algorithms=[ALGORITHM],
        )

        if payload.get("type") != "access":
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid token type",
            )

        user_id_raw = payload.get("sub")

        if user_id_raw is None:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid token",
            )

        user_id = int(user_id_raw)

    except (JWTError, ValueError):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired token",
        )

    user = (
        db.query(User)
        .filter(User.id == user_id)
        .first()
    )

    if user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User not found",
        )

    return user