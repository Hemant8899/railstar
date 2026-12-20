# Railstar NTES development adapter

This is an isolated **development/test** Python service around `ntes-client==0.1.4`.
It is not connected to the Railstar frontend, current RailEngine provider, or production deployment.

## Important usage and legal limits

- The package was tested locally by the project owner, but successful responses do not establish official support, accuracy, uptime, a service-level agreement, or permission to use railway data commercially.
- The package is an unofficial client. Verify the package's current license and the upstream data provider's terms directly before any public or revenue-generating use.
- Keep this adapter disabled by default. Do not deploy it as a public passenger API.
- Do not commit real tokens, credentials, PNRs, or other personal data.
- PNR lookup is intentionally not exposed.

## Local setup

Python 3.10+ is recommended. In a virtual environment:

```bash
cd services/ntes-dev
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
```

Set a long random development token and explicitly enable the adapter:

```bash
export RAILSTAR_NTES_DEV_ENABLED=true
export RAILSTAR_NTES_DEV_TOKEN='replace-with-a-long-random-secret'
uvicorn app:app --host 127.0.0.1 --port 8787
```

The service binds to localhost in this example. Keep it that way for local testing.

## Endpoints

All data endpoints require `Authorization: Bearer <token>`.

- `GET /health` — package/service health; no upstream request.
- `GET /v1/trains/{number}/live?start_date=20-Dec-2026`
- `GET /v1/trains/{number}/schedule?start_date=20-Dec-2026`
- `GET /v1/trains/{number}/info`
- `GET /v1/trains/{number}/exceptions`
- `GET /v1/trains/{number}/route-points?start_date=20-Dec-2026`
- `GET /v1/stations/{code}/live?hours=2`
- `GET /v1/search?q=Tejas%20Raj`
- `GET /v1/trains-between?from_station=MMCT&to_station=NDLS`

Interactive API documentation is available at `/docs` while running locally.

## Example request

```bash
curl -H "Authorization: Bearer $RAILSTAR_NTES_DEV_TOKEN" \
  "http://127.0.0.1:8787/v1/trains/12951/live?start_date=20-Dec-2026"
```

## Integration status

No frontend calls, environment variables, production routes, or RailEngine behavior are changed by this adapter. Review and approve a separate integration change only after technical, operational, and legal checks are complete.
