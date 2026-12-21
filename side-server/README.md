# Railstar Side Server

This is an isolated Cloudflare Worker source folder inside the `Hemant8899/railstar` repository.

## Safety

- This worker is separate from the existing `railtrack-side-server`.
- It uses the Worker name `railstar-side-server`.
- It does not change or replace the existing Worker.
- It has no secrets or external service dependencies.

## Routes

- `GET /` — basic service response
- `GET /health` — health response
- Other paths — JSON 404

## Logs

The Worker emits structured request and error logs using `console.log` and `console.error`. View them in Cloudflare Workers Logs or with Wrangler tail. These are platform logs, not a persistent application log database.

## Deploy separately

From the repository root, deploy only this Worker with:

```sh
npx wrangler deploy --config side-server/wrangler.toml
```

Do not change the existing production Worker or its deployment workflow when setting this up. First connect and verify this folder in a separate Cloudflare Worker configuration.
