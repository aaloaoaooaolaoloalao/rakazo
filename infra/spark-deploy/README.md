# Spark pull-based deploy (backend-1)

Merges to `spark/main` publish `ghcr.io/<owner>/rakazo/app:spark-main-<sha9>` from GitHub Actions. This directory installs a timer on the server that pulls new images and rolls out the same steps you would run by hand: database backup, compose override update, migrate, `up`, health checks, and automatic rollback.

This does **not** replace upstream `main` deploys or SSH-based production rollout.

## Prerequisites

- Compose checkout with `docker-compose.images.yml`, `docker-compose.override.yml`, and `.env` (all mode `600`).
- Passwordless `sudo` for Docker (the systemd unit runs as root).
- `git`, `curl`, `python3`, and `flock` on the host.
- Read-only GHCR token file (mode `600`).

## Install

1. Sync this repo on the server (or copy `infra/spark-deploy/` from the branch you trust).
2. Install the scripts:

   ```bash
   sudo install -d -m 755 /usr/local/lib/rakazo
   sudo install -m 755 infra/spark-deploy/spark-deploy.sh /usr/local/lib/rakazo/spark-deploy.sh
   sudo install -m 755 infra/spark-deploy/check-services.py /usr/local/lib/rakazo/check-services.py
   sudo install -m 644 infra/spark-deploy/defaults.env /usr/local/lib/rakazo/defaults.env
   sudo install -m 644 infra/spark-deploy/defaults.env /usr/local/lib/rakazo/spark-deploy.defaults.env
   ```

3. Configure `/etc/rakazo/spark-deploy.env` (chmod `600`). **`SPARK_COMPOSE_DIR`** and **`SPARK_GHCR_TOKEN_FILE`** are required; the deploy exits immediately if either is unset.

   ```bash
   sudo mkdir -p /etc/rakazo
   sudo cp infra/spark-deploy/defaults.env /etc/rakazo/spark-deploy.env
   sudoedit /etc/rakazo/spark-deploy.env
   ```

   Example:

   ```bash
   SPARK_COMPOSE_DIR="/home/alonshelly315/rakazo"
   SPARK_GHCR_TOKEN_FILE="/home/alonshelly315/.config/rakazo/ghcr-read.token"
   SPARK_IMAGE_REPO="ghcr.io/aaloaoaooaolaoloalao/rakazo/app"
   ```

4. Install and enable the timer:

   ```bash
   sudo cp infra/spark-deploy/rakazo-spark-deploy.{service,timer} /etc/systemd/system/
   sudo systemctl daemon-reload
   sudo systemctl enable --now rakazo-spark-deploy.timer
   ```

5. Dry-run once (checks helpers, prints planned steps, no changes):

   ```bash
   sudo /usr/local/lib/rakazo/spark-deploy.sh --dry-run
   ```

6. Optional manual deploy:

   ```bash
   sudo systemctl start rakazo-spark-deploy.service
   ```

7. Optional first image before the next `spark/main` push: run **Actions → publish-spark-server-image → Run workflow** (ref defaults to `spark/main`).

Logs append to `<SPARK_COMPOSE_DIR>/logs/spark-deploy.log` by default. Deployed commit SHA is stored in `<SPARK_COMPOSE_DIR>/.spark-deployed-sha` (owned by the compose directory user). Backups and generated rollback scripts are owned the same way so you can run rollback without root-owned files in the compose tree.

## How it chooses a version

1. `git ls-remote` resolves `spark/main` HEAD (commit order, not registry time).
2. Target tag is `spark-main-<first-9-hex-of-HEAD>`.
3. Skips when HEAD equals `.spark-deployed-sha` and health checks pass.
4. Refuses to move backward on `spark/main` (HEAD must be a descendant of the deployed commit).
5. Waits if the image tag is not in GHCR yet (CI still building).

`RAKAZO_DEPLOYED_MIGRATIONS` in `docker-compose.override.yml` is preserved across deploys and passed to `migrate`; deferred drops are never forced.

## Uninstall

```bash
sudo systemctl disable --now rakazo-spark-deploy.timer
sudo rm -f /etc/systemd/system/rakazo-spark-deploy.{service,timer}
sudo systemctl daemon-reload
sudo rm -f /usr/local/lib/rakazo/spark-deploy.sh /usr/local/lib/rakazo/check-services.py /usr/local/lib/rakazo/spark-deploy.defaults.env
```

Leave the compose directory data, `.env`, and overrides in place.

## Rollback

Each deploy writes:

- `<SPARK_COMPOSE_DIR>/backups/pre-<sha7>-<UTC>.dump` — Postgres backup
- `<SPARK_COMPOSE_DIR>/backups/pre-<sha7>-<UTC>.override.yml` — override copy
- `<SPARK_COMPOSE_DIR>/rollback-<sha7>.sh` — restores that override, runs migrate, brings api/worker/web up

If a deploy left the stack unhealthy, run the generated script **with sudo** (it calls `docker compose`):

```bash
cd ~/rakazo && sudo ./rollback-<sha7>.sh
```

Failed deploys also auto-restore the pre-deploy override before exit.