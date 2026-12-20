"""Isolated development adapter for the ntes-client package.

This service is disabled unless explicitly enabled and protected by a bearer token.
It is not wired into the Railstar website or production RailEngine path.
"""
from __future__ import annotations

import hmac
import os
import re
from importlib.metadata import PackageNotFoundError, version
from typing import Any

from fastapi import Depends, FastAPI, Header, HTTPException, Query
from ntes import NTESClient

app = FastAPI(
    title="Railstar NTES Development Adapter",
    version="0.1.0",
    description="Development-only adapter. Not an official railway API.",
)

TRAIN_RE = re.compile(r"^\d{5}$")
STATION_RE = re.compile(r"^[A-Z0-9]{2,6}$")


def get_client() -> NTESClient:
    try:
        return NTESClient(timeout=20, retries=1)
    except Exception as exc:  # pragma: no cover - defensive adapter boundary
        raise HTTPException(status_code=502, detail=f"NTES client initialization failed: {type(exc).__name__}") from exc


def require_dev_access(authorization: str | None = Header(default=None)) -> None:
    if os.getenv("RAILSTAR_NTES_DEV_ENABLED", "").lower() != "true":
        raise HTTPException(status_code=503, detail="NTES development adapter is disabled.")
    expected = os.getenv("RAILSTAR_NTES_DEV_TOKEN", "")
    if len(expected) < 24:
        raise HTTPException(status_code=503, detail="Configure a strong RAILSTAR_NTES_DEV_TOKEN before enabling this adapter.")
    supplied = authorization or ""
    if not supplied.startswith("Bearer ") or not hmac.compare_digest(supplied[7:], expected):
        raise HTTPException(status_code=401, detail="A valid Bearer token is required.")


def validate_train(number: str) -> str:
    value = number.strip()
    if not TRAIN_RE.fullmatch(value):
        raise HTTPException(status_code=422, detail="Train number must contain exactly five digits.")
    return value


def validate_station(code: str) -> str:
    value = code.strip().upper()
    if not STATION_RE.fullmatch(value):
        raise HTTPException(status_code=422, detail="Station code must contain 2 to 6 letters or digits.")
    return value


def call_ntes(fn):
    try:
        return fn()
    except HTTPException:
        raise
    except Exception as exc:
        # Avoid returning upstream payloads, credentials, or internal traces.
        raise HTTPException(status_code=502, detail=f"NTES request failed: {type(exc).__name__}") from exc


@app.get("/health")
def health() -> dict[str, Any]:
    try:
        package_version = version("ntes-client")
    except PackageNotFoundError:
        package_version = "not-installed"
    return {
        "ok": True,
        "service": "railstar-ntes-dev",
        "package": "ntes-client",
        "package_version": package_version,
        "enabled": os.getenv("RAILSTAR_NTES_DEV_ENABLED", "").lower() == "true",
    }


@app.get("/v1/trains/{train_number}/live", dependencies=[Depends(require_dev_access)])
def live_status(
    train_number: str,
    start_date: str = Query(pattern=r"^\d{2}-[A-Za-z]{3}-\d{4}$", description="DD-Mon-YYYY"),
    client: NTESClient = Depends(get_client),
):
    number = validate_train(train_number)
    return call_ntes(lambda: client.live_status(number, start_date))


@app.get("/v1/trains/{train_number}/schedule", dependencies=[Depends(require_dev_access)])
def schedule(
    train_number: str,
    start_date: str = Query(default="", pattern=r"^(|\d{2}-[A-Za-z]{3}-\d{4})$"),
    client: NTESClient = Depends(get_client),
):
    number = validate_train(train_number)
    return call_ntes(lambda: client.schedule(number, start_date))


@app.get("/v1/trains/{train_number}/info", dependencies=[Depends(require_dev_access)])
def train_info(train_number: str, client: NTESClient = Depends(get_client)):
    number = validate_train(train_number)
    return call_ntes(lambda: client.train_info(number))


@app.get("/v1/trains/{train_number}/exceptions", dependencies=[Depends(require_dev_access)])
def exceptions(train_number: str, client: NTESClient = Depends(get_client)):
    number = validate_train(train_number)
    return call_ntes(lambda: client.exceptions(number))


@app.get("/v1/stations/{station_code}/live", dependencies=[Depends(require_dev_access)])
def station_live(
    station_code: str,
    hours: int = Query(default=2, ge=1, le=24),
    client: NTESClient = Depends(get_client),
):
    code = validate_station(station_code)
    return call_ntes(lambda: client.station_live(code, hours=hours))


@app.get("/v1/search", dependencies=[Depends(require_dev_access)])
def search(
    q: str = Query(min_length=2, max_length=80),
    client: NTESClient = Depends(get_client),
):
    return call_ntes(lambda: client.search(q.strip()))


@app.get("/v1/trains-between", dependencies=[Depends(require_dev_access)])
def trains_between(
    from_station: str = Query(min_length=2, max_length=6),
    to_station: str = Query(min_length=2, max_length=6),
    train_type: str = Query(default="XXX", min_length=1, max_length=8),
    client: NTESClient = Depends(get_client),
):
    origin = validate_station(from_station)
    destination = validate_station(to_station)
    return call_ntes(lambda: client.trains_between(origin, destination, train_type=train_type.upper()))


@app.get("/v1/trains/{train_number}/route-points", dependencies=[Depends(require_dev_access)])
def route_points(
    train_number: str,
    start_date: str = Query(pattern=r"^\d{2}-[A-Za-z]{3}-\d{4}$"),
    client: NTESClient = Depends(get_client),
):
    number = validate_train(train_number)
    payload = call_ntes(lambda: client.live_status(number, start_date))
    points: list[dict[str, Any]] = []
    for main in payload.get("STNS", []) or []:
        points.append({
            "code": main.get("SC"),
            "name": main.get("SN"),
            "distance": main.get("DIST"),
            "arrival": main.get("ETA"),
            "departure": main.get("ETD"),
            "kind": "MAIN",
            "delay": main.get("DF"),
        })
        for middle in main.get("WTTSTNS", []) or []:
            points.append({
                "code": middle.get("SC"),
                "name": middle.get("SN"),
                "distance": middle.get("DIST"),
                "arrival": middle.get("STA"),
                "departure": middle.get("STD"),
                "kind": "INTERMEDIATE",
                "delay": None,
            })

    def distance_key(point: dict[str, Any]) -> int:
        try:
            return int(point.get("distance") or 0)
        except (TypeError, ValueError):
            return 0

    points.sort(key=distance_key)
    return {
        "train_number": number,
        "start_date": start_date,
        "total_points": len(points),
        "last_reported_station": {
            "code": payload.get("LSTN"),
            "name": payload.get("LSTNN"),
            "time": payload.get("LTIME"),
        },
        "next_intermediate_station": {
            "code": payload.get("NSTN"),
            "name": payload.get("NSTNN"),
        },
        "next_stoppage": {
            "code": payload.get("NPSTN"),
            "name": payload.get("NPSTNN"),
        },
        "position": payload.get("CPOS"),
        "last_update": payload.get("LUPDT"),
        "points": points,
    }
