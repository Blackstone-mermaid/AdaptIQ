"""
Centralized input validation utilities.

Provides consistent validation for user inputs across the application.
"""

import re
from typing import Optional, List, Tuple
from fastapi import HTTPException, status


class ValidationError(Exception):
    """Custom validation error with structured details."""
    def __init__(self, code: str, message: str, field: Optional[str] = None):
        self.code = code
        self.message = message
        self.field = field
        super().__init__(message)


def validate_email(email: str) -> Tuple[bool, Optional[str]]:
    """
    Validate email format.
    Returns (is_valid, error_message).
    """
    if not email or not isinstance(email, str):
        return False, "Email is required"
    
    email = email.strip().lower()
    
    # Basic email regex - not perfect but catches common issues
    email_pattern = r'^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$'
    if not re.match(email_pattern, email):
        return False, "Invalid email format"
    
    if len(email) > 255:
        return False, "Email is too long (max 255 characters)"
    
    return True, None


def validate_username(username: str) -> Tuple[bool, Optional[str]]:
    """
    Validate username format.
    Returns (is_valid, error_message).
    """
    if not username or not isinstance(username, str):
        return False, "Username is required"
    
    username = username.strip()
    
    if len(username) < 3:
        return False, "Username must be at least 3 characters"
    
    if len(username) > 50:
        return False, "Username must be at most 50 characters"
    
    # Only allow alphanumeric, hyphens, underscores
    if not re.match(r'^[a-zA-Z0-9_-]+$', username):
        return False, "Username can only contain letters, numbers, hyphens, and underscores"
    
    return True, None


def validate_subject(subject: str) -> Tuple[bool, Optional[str]]:
    """
    Validate subject/topic name.
    Returns (is_valid, error_message).
    """
    if not subject or not isinstance(subject, str):
        return False, "Subject is required"
    
    subject = subject.strip()
    
    if len(subject) < 2:
        return False, "Subject must be at least 2 characters"
    
    if len(subject) > 100:
        return False, "Subject must be at most 100 characters"
    
    # Allow letters, numbers, spaces, and common punctuation
    if not re.match(r'^[a-zA-Z0-9\s\-,.&]+$', subject):
        return False, "Subject contains invalid characters"
    
    return True, None


def validate_difficulty(difficulty: str) -> Tuple[bool, Optional[str]]:
    """
    Validate difficulty level.
    Returns (is_valid, error_message).
    """
    valid_difficulties = {"easy", "medium", "hard", "auto"}
    
    if not difficulty or not isinstance(difficulty, str):
        return False, "Difficulty is required"
    
    difficulty = difficulty.strip().lower()
    
    if difficulty not in valid_difficulties:
        return False, f"Difficulty must be one of: {', '.join(sorted(valid_difficulties))}"
    
    return True, None


def validate_confidence(confidence: str) -> Tuple[bool, Optional[str]]:
    """
    Validate confidence level.
    Returns (is_valid, error_message).
    """
    valid_confidences = {"very_sure", "fairly_sure", "guessing", "clueless"}
    
    if not confidence or not isinstance(confidence, str):
        return False, "Confidence is required"
    
    confidence = confidence.strip().lower()
    
    if confidence not in valid_confidences:
        return False, f"Confidence must be one of: {', '.join(sorted(valid_confidences))}"
    
    return True, None


def validate_response_time(time: float) -> Tuple[bool, Optional[str]]:
    """
    Validate response time.
    Returns (is_valid, error_message).
    """
    if not isinstance(time, (int, float)):
        return False, "Response time must be a number"
    
    if time < 0:
        return False, "Response time cannot be negative"
    
    if time > 3600:  # 1 hour max
        return False, "Response time is too long (max 1 hour)"
    
    return True, None


def validate_file_upload(filename: str, size: int, allowed_extensions: List[str], max_size: int) -> Tuple[bool, Optional[str]]:
    """
    Validate file upload.
    Returns (is_valid, error_message).
    """
    if not filename or not isinstance(filename, str):
        return False, "Filename is required"
    
    # Check file extension
    ext = "." + filename.rsplit(".", 1)[-1].lower() if "." in filename else ""
    if ext not in allowed_extensions:
        return False, f"File type not allowed. Allowed: {', '.join(allowed_extensions)}"
    
    # Check file size
    if size > max_size:
        return False, f"File too large (max {max_size // (1024*1024)} MB)"
    
    if size == 0:
        return False, "File is empty"
    
    return True, None


def raise_validation_error(code: str, message: str, field: Optional[str] = None):
    """
    Raise a structured HTTPException for validation errors.
    """
    detail = {
        "success": False,
        "error": {
            "code": code,
            "message": message
        }
    }
    if field:
        detail["error"]["field"] = field
    
    raise HTTPException(
        status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
        detail=detail
    )
