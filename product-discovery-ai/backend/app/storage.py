"""Object storage: local filesystem (development) or any S3-compatible bucket."""
from __future__ import annotations

import os
import re
from pathlib import Path

import httpx

from .config import get_settings

MAX_DOWNLOAD_BYTES = 300 * 1024 * 1024


def _safe_key(key: str) -> str:
    key = key.lstrip("/")
    if ".." in key.split("/") or not re.fullmatch(r"[A-Za-z0-9_\-./]+", key):
        raise ValueError("invalid storage key")
    return key


class Storage:
    def __init__(self) -> None:
        self.s = get_settings()
        self._s3 = None
        if self.s.storage_backend == "s3":
            import boto3

            self._s3 = boto3.client("s3", endpoint_url=self.s.s3_endpoint_url, region_name=self.s.s3_region,
                                    aws_access_key_id=self.s.aws_access_key_id, aws_secret_access_key=self.s.aws_secret_access_key)

    def put_from_url(self, key: str, url: str, content_type: str = "video/mp4") -> int:
        key = _safe_key(key)
        with httpx.stream("GET", url, timeout=120, follow_redirects=True) as r:
            r.raise_for_status()
            chunks, size = [], 0
            for chunk in r.iter_bytes():
                size += len(chunk)
                if size > MAX_DOWNLOAD_BYTES:
                    raise ValueError("file too large")
                chunks.append(chunk)
        data = b"".join(chunks)
        if self._s3:
            self._s3.put_object(Bucket=self.s.s3_bucket, Key=key, Body=data, ContentType=content_type)
        else:
            path = Path(self.s.storage_local_dir) / key
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(data)
        return size

    def local_path(self, key: str) -> Path | None:
        if self._s3:
            return None
        p = Path(self.s.storage_local_dir) / _safe_key(key)
        return p if p.exists() else None

    def signed_url(self, key: str, seconds: int = 3600) -> str | None:
        if not self._s3:
            return None
        return self._s3.generate_presigned_url("get_object", Params={"Bucket": self.s.s3_bucket, "Key": _safe_key(key)}, ExpiresIn=seconds)

    def delete(self, key: str) -> None:
        key = _safe_key(key)
        if self._s3:
            self._s3.delete_object(Bucket=self.s.s3_bucket, Key=key)
        else:
            p = Path(self.s.storage_local_dir) / key
            if p.exists():
                os.remove(p)
