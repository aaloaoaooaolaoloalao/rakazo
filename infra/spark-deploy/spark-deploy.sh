#!/usr/bin/env bash
# Pull-based deploy for the Spark stack on backend-1: follows spark/main by commit order,
# not registry push time. Run manually or from rakazo-spark-deploy.timer.
set -Eeuo pipefail

DRY_RUN=0
if [[ "${1:-}" == "--dry-run" ]]; then
  DRY_RUN=1
elif [[ -n "${1:-}" ]]; then
  echo "Usage: $0 [--dry-run]" >&2
  exit 2
fi

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

if [[ -r "${SCRIPT_DIR}/defaults.env" ]]; then
  # shellcheck source=defaults.env
  source "${SCRIPT_DIR}/defaults.env"
fi
if [[ -r "${SPARK_DEPLOY_CONFIG:-/etc/rakazo/spark-deploy.env}" ]]; then
  # shellcheck source=/dev/null
  source "${SPARK_DEPLOY_CONFIG:-/etc/rakazo/spark-deploy.env}"
fi
require_env() {
  local name="$1" value="${!1:-}"
  if [[ -z "${value}" ]]; then
    echo "Set ${name} in ${SPARK_DEPLOY_CONFIG:-/etc/rakazo/spark-deploy.env}" >&2
    exit 1
  fi
}

require_env SPARK_COMPOSE_DIR
require_env SPARK_GHCR_TOKEN_FILE

COMPOSE_DIR="${SPARK_COMPOSE_DIR}"
GHCR_TOKEN_FILE="${SPARK_GHCR_TOKEN_FILE}"
CHECK_SERVICES="${SCRIPT_DIR}/check-services.py"
IMAGE_REPO="${SPARK_IMAGE_REPO:-ghcr.io/${SPARK_GITHUB_REPO:-aaloaoaooaolaoloalao/rakazo}/app}"
GIT_REMOTE="${SPARK_GIT_REMOTE:-https://github.com/aaloaoaooaolaoloalao/rakazo.git}"
GIT_BRANCH="${SPARK_GIT_BRANCH:-spark/main}"
PUBLIC_HEALTH_URL="${SPARK_PUBLIC_HEALTH_URL:-https://34-165-87-142.sslip.io}"
API_HEALTH_URL="${SPARK_API_HEALTH_URL:-http://127.0.0.1:3100/health}"
LOG_FILE="${SPARK_DEPLOY_LOG:-${COMPOSE_DIR}/logs/spark-deploy.log}"
STATE_FILE="${SPARK_STATE_FILE:-${COMPOSE_DIR}/.spark-deployed-sha}"
BACKUP_DIR="${SPARK_BACKUP_DIR:-${COMPOSE_DIR}/backups}"
LOCK_FILE="${SPARK_LOCK_FILE:-${COMPOSE_DIR}/.spark-deploy.lock}"
GIT_CACHE="${SPARK_GIT_CACHE:-${COMPOSE_DIR}/.spark-deploy-git}"
COMPOSE_BASE=(docker-compose.images.yml)
COMPOSE_OVERRIDE=(docker-compose.override.yml)
COMPOSE=(sudo docker compose --env-file .env -f "${COMPOSE_BASE[@]}" -f "${COMPOSE_OVERRIDE[@]}")
COMPOSE_OWNER_UID=""
COMPOSE_OWNER_GID=""

resolve_compose_owner() {
  COMPOSE_OWNER_UID="$(stat -c '%u' "${COMPOSE_DIR}")"
  COMPOSE_OWNER_GID="$(stat -c '%g' "${COMPOSE_DIR}")"
}

chown_for_compose_user() {
  local path
  for path in "$@"; do
    [[ -e "${path}" ]] || continue
    if ((DRY_RUN)); then
      plan "chown ${COMPOSE_OWNER_UID}:${COMPOSE_OWNER_GID} ${path}"
      continue
    fi
    chown "${COMPOSE_OWNER_UID}:${COMPOSE_OWNER_GID}" "${path}"
  done
}

verify_helpers() {
  local missing=0 cmd
  for cmd in git curl python3 flock; do
    if ! command -v "${cmd}" >/dev/null 2>&1; then
      echo "Missing required command: ${cmd}" >&2
      missing=1
    fi
  done
  if [[ ! -r "${CHECK_SERVICES}" ]]; then
    echo "Missing health helper ${CHECK_SERVICES} (install check-services.py next to spark-deploy.sh)" >&2
    missing=1
  fi
  if [[ ! -s "${GHCR_TOKEN_FILE}" ]]; then
    echo "GHCR token file is missing or empty: ${GHCR_TOKEN_FILE}" >&2
    missing=1
  fi
  if ((missing != 0)); then
    exit 1
  fi
  plan "helpers present: check-services.py, git, curl, python3, flock, ghcr token"
}

log() {
  local line
  line="[$(date -u +%Y-%m-%dT%H:%M:%SZ)] $*"
  # stderr only: stdout is reserved for machine-readable function results (e.g. backup_stack).
  printf '%s\n' "$line" >&2
  mkdir -p "$(dirname "${LOG_FILE}")"
  printf '%s\n' "$line" >>"${LOG_FILE}"
}

plan() {
  if ((DRY_RUN)); then
    printf 'DRY-RUN: %s\n' "$*" >&2
  fi
  log "$*"
}

run_cmd() {
  if ((DRY_RUN)); then
    plan "would run: $*"
    return 0
  fi
  log "run: $*"
  "$@"
}

ghcr_login() {
  local user token
  token="$(tr -d '[:space:]' <"${GHCR_TOKEN_FILE}")"
  user="${SPARK_GHCR_USER:-$(basename "${GHCR_TOKEN_FILE}" .token)}"
  if [[ "${token}" == github_pat_* || "${token}" == ghp_* ]]; then
    user="${SPARK_GHCR_USER:-git}"
  fi
  plan "docker login ghcr.io (token from ${GHCR_TOKEN_FILE})"
  if ((DRY_RUN)); then
    return 0
  fi
  printf '%s' "${token}" | sudo docker login ghcr.io --username "${user}" --password-stdin >/dev/null
}

APPLIED_MIGRATIONS_SQL=$'SELECT string_agg(migration_name, \',\' ORDER BY migration_name) FROM _prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL'

migration_inventory_count() {
  local list="$1"
  [[ -n "${list}" ]] || { echo 0; return; }
  awk -F, '{print NF}' <<<"${list}"
}

query_applied_migrations_from_db() {
  local result user db
  user="$(read_setting POSTGRES_USER)"
  [[ -n "${user}" ]] || user=rakazo
  db="$(read_setting POSTGRES_DB)"
  [[ -n "${db}" ]] || db=rakazo
  plan "query applied migrations from postgres (database ${db})"
  if ((DRY_RUN)); then
    plan "docker compose exec -T postgres psql -U <user> -d ${db} -At (_prisma_migrations inventory)"
  fi
  if ! result="$(
    cd "${COMPOSE_DIR}"
    sudo docker compose --env-file .env -f "${COMPOSE_BASE[@]}" -f "${COMPOSE_OVERRIDE[@]}" \
      exec -T postgres psql -U "${user}" -d "${db}" -At -c "${APPLIED_MIGRATIONS_SQL}" 2>/dev/null |
      tr -d '[:space:]'
  )"; then
    echo "Could not query _prisma_migrations; refusing to migrate." >&2
    return 1
  fi
  printf '%s' "${result}"
}

read_migrations_override() {
  local override="${COMPOSE_DIR}/${COMPOSE_OVERRIDE[0]}" explicit=""
  if [[ -r "${override}" ]]; then
    explicit="$(python3 - "${override}" <<'PY'
import re
import sys

path = sys.argv[1]
text = open(path, encoding="utf-8").read()
block = re.search(r"(?ms)^\s*migrate:\s*\n(.*?)(?=^\S|\Z)", text)
if not block:
    sys.exit(0)
for line in block.group(1).splitlines():
    stripped = line.strip()
    if stripped.startswith("#"):
        continue
    m = re.match(r"RAKAZO_DEPLOYED_MIGRATIONS:\s*(.+)\s*$", stripped)
    if m:
        print(m.group(1).strip().strip('"').strip("'"))
        break
PY
)"
  fi
  if [[ -n "${explicit}" ]]; then
    printf '%s' "${explicit}"
    return 0
  fi
  explicit="$(read_setting RAKAZO_DEPLOYED_MIGRATIONS)"
  [[ -n "${explicit}" ]] && printf '%s' "${explicit}"
}

resolve_deployed_migrations() {
  local from_db override count
  if ! from_db="$(query_applied_migrations_from_db)"; then
    return 1
  fi
  override="$(read_migrations_override || true)"
  if [[ -n "${override}" ]]; then
    plan "using explicit RAKAZO_DEPLOYED_MIGRATIONS override"
    from_db="${override}"
  fi
  if [[ -z "${from_db}" ]]; then
    echo "Applied migration inventory is empty; refusing to migrate or swap images." >&2
    return 1
  fi
  count="$(migration_inventory_count "${from_db}")"
  plan "RAKAZO_DEPLOYED_MIGRATIONS inventory: ${count} migrations"
  printf '%s' "${from_db}"
}

read_setting() {
  local key="$1"
  local value
  value="$(sed -n "s/^${key}=//p" "${COMPOSE_DIR}/.env" 2>/dev/null | tail -n 1)"
  value="${value%$'\r'}"
  case "${value}" in
    \"*) value="${value#\"}"; value="${value%%\"*}" ;;
    \'*) value="${value#\'}"; value="${value%%\'*}" ;;
    *) value="${value%%[[:space:]]#*}"; value="${value%"${value##*[![:space:]]}"}" ;;
  esac
  printf '%s' "${value}"
}

resolve_public_health() {
  local host
  host="$(read_setting RAKAZO_HOST)"
  if [[ -n "${host}" ]]; then
    PUBLIC_HEALTH_URL="https://${host}/health"
  else
    PUBLIC_HEALTH_URL="${PUBLIC_HEALTH_URL%/}"
    [[ "${PUBLIC_HEALTH_URL}" == */health ]] || PUBLIC_HEALTH_URL="${PUBLIC_HEALTH_URL}/health"
  fi
}

fetch_spark_head() {
  git ls-remote "${GIT_REMOTE}" "refs/heads/${GIT_BRANCH#refs/heads/}" 2>/dev/null | awk 'NR==1 { print $1; exit }'
}

ensure_git_cache() {
  if [[ -d "${GIT_CACHE}/.git" ]]; then
    return 0
  fi
  plan "git clone --bare ${GIT_REMOTE} ${GIT_CACHE}"
  if ((DRY_RUN)); then
    return 0
  fi
  rm -rf "${GIT_CACHE}"
  git clone --bare --quiet "${GIT_REMOTE}" "${GIT_CACHE}"
}

git_cache_fetch() {
  ensure_git_cache
  if ((DRY_RUN)); then
    return 0
  fi
  git --git-dir="${GIT_CACHE}" fetch --quiet origin "${GIT_BRANCH#refs/heads/}:${GIT_BRANCH#refs/heads/}"
}

is_ancestor() {
  local maybe_ancestor="$1" descendant="$2"
  if [[ "${maybe_ancestor}" == "${descendant}" ]]; then
    return 0
  fi
  if ((DRY_RUN)); then
    plan "git merge-base --is-ancestor ${maybe_ancestor} ${descendant}"
    return 0
  fi
  git_cache_fetch
  git --git-dir="${GIT_CACHE}" merge-base --is-ancestor "${maybe_ancestor}" "${descendant}"
}

read_deployed_sha() {
  if [[ -r "${STATE_FILE}" ]]; then
    tr -d '[:space:]' <"${STATE_FILE}"
    return 0
  fi
  local override tag
  override="${COMPOSE_DIR}/${COMPOSE_OVERRIDE[0]}"
  [[ -r "${override}" ]] || return 0
  tag="$(grep -E 'image:[[:space:]]*'"${IMAGE_REPO}"':spark-main-' "${override}" | head -n 1 | sed -E 's/.*spark-main-([0-9a-f]+).*/\1/')"
  [[ "${tag}" =~ ^[0-9a-f]{9}$ ]] || return 0
  if ((DRY_RUN)); then
    printf 'dry-run-sha-for-%s' "${tag}"
    return 0
  fi
  git_cache_fetch
  git --git-dir="${GIT_CACHE}" rev-parse --verify "${tag}^{commit}" 2>/dev/null || true
}

update_override_images() {
  local tag_ref="$1"
  local override="${COMPOSE_DIR}/${COMPOSE_OVERRIDE[0]}"
  local image="${IMAGE_REPO}:${tag_ref}"
  plan "set api/worker/web/migrate image to ${image} in ${override}"
  if ((DRY_RUN)); then
    return 0
  fi
  python3 - "${override}" "${image}" <<'PY'
import re
import sys

path, image = sys.argv[1], sys.argv[2]
services = ("api", "worker", "web", "migrate")
text = open(path, encoding="utf-8").read()

def replace_service_image(body: str, service: str) -> str:
    pattern = rf"(?ms)(^  {re.escape(service)}:\n)(.*?)(?=^  [^ ]|\Z)"
    match = re.search(pattern, body)
    if not match:
        return body
    header, block = match.group(1), match.group(2)
    if re.search(r"(?m)^    image:", block):
        block = re.sub(r"(?m)^    image:.*$", f"    image: {image}", block, count=1)
    else:
        block = f"    image: {image}\n{block}"
    return body[: match.start()] + header + block + body[match.end() :]

for service in services:
    text = replace_service_image(text, service)

open(path, "w", encoding="utf-8").write(text)
PY
}

backup_stack() {
  local sha_short="$1" ts stamp
  ts="$(date -u +%Y%m%dT%H%M%SZ)"
  sha_short="${sha_short::7}"
  stamp="pre-${sha_short}-${ts}"
  mkdir -p "${BACKUP_DIR}"
  plan "pg_dump -> ${BACKUP_DIR}/${stamp}.dump"
  if ! ((DRY_RUN)); then
  (
    cd "${COMPOSE_DIR}"
    sudo docker compose --env-file .env -f "${COMPOSE_BASE[@]}" -f "${COMPOSE_OVERRIDE[@]}" \
      exec -T postgres pg_dump -U "$(read_setting POSTGRES_USER || echo rakazo)" -Fc \
      "$(read_setting POSTGRES_DB || echo rakazo)" |
      sudo tee "${BACKUP_DIR}/${stamp}.dump" >/dev/null
  )
  fi
  plan "cp ${COMPOSE_OVERRIDE[0]} -> ${BACKUP_DIR}/${stamp}.override.yml"
  if ! ((DRY_RUN)); then
    cp "${COMPOSE_DIR}/${COMPOSE_OVERRIDE[0]}" "${BACKUP_DIR}/${stamp}.override.yml"
    chown_for_compose_user "${BACKUP_DIR}/${stamp}.dump" "${BACKUP_DIR}/${stamp}.override.yml"
  fi
  printf '%s\n' "${stamp}"
}

write_rollback_script() {
  local override_backup="$1" previous_image="$2" sha_short="$3" migrations="$4"
  local script="${COMPOSE_DIR}/rollback-${sha_short::7}.sh"
  plan "write ${script} restoring ${override_backup} (previous image ${previous_image})"
  if ((DRY_RUN)); then
    plan "rollback script migrate -e RAKAZO_DEPLOYED_MIGRATIONS=($(migration_inventory_count "${migrations}") migrations)"
    return 0
  fi
  cat >"${script}" <<EOF
#!/usr/bin/env bash
# Restores the compose override saved immediately before this deploy. Run with sudo.
set -euo pipefail
cd "${COMPOSE_DIR}"
cp "${override_backup}" docker-compose.override.yml
args=(sudo docker compose --env-file .env -f docker-compose.images.yml -f docker-compose.override.yml run --rm -T -e "RAKAZO_DEPLOYED_MIGRATIONS=${migrations}")
args+=(migrate)
"\${args[@]}"
sudo docker compose --env-file .env -f docker-compose.images.yml -f docker-compose.override.yml up -d --pull never api worker web
echo "Rolled back using ${override_backup}"
EOF
  chmod 700 "${script}"
  chown_for_compose_user "${script}"
}

pull_image() {
  local tag_ref="$1"
  plan "docker pull ${IMAGE_REPO}:${tag_ref}"
  if ((DRY_RUN)); then
    return 0
  fi
  sudo docker pull "${IMAGE_REPO}:${tag_ref}"
}

run_migrate() {
  local migrations="$1"
  [[ -n "${migrations}" ]] || {
    echo "Refusing to run migrate without RAKAZO_DEPLOYED_MIGRATIONS." >&2
    return 1
  }
  local args=(run --rm -T -e "RAKAZO_DEPLOYED_MIGRATIONS=${migrations}")
  args+=(migrate)
  plan "${COMPOSE[*]} ${args[*]}"
  if ((DRY_RUN)); then
    return 0
  fi
  (
    cd "${COMPOSE_DIR}"
    sudo docker compose --env-file .env -f "${COMPOSE_BASE[@]}" -f "${COMPOSE_OVERRIDE[@]}" "${args[@]}"
  )
}

roll_forward() {
  plan "${COMPOSE[*]} up -d --pull never api worker web"
  if ((DRY_RUN)); then
    return 0
  fi
  (
    cd "${COMPOSE_DIR}"
    sudo docker compose --env-file .env -f "${COMPOSE_BASE[@]}" -f "${COMPOSE_OVERRIDE[@]}" \
      up -d --pull never api worker web
  )
}

health_ok() {
  plan "curl -f ${API_HEALTH_URL}"
  plan "curl -f ${PUBLIC_HEALTH_URL}"
  plan "check worker container running (compose project rakazo)"
  if ((DRY_RUN)); then
    return 0
  fi
  curl --fail --silent --show-error --max-time 20 "${API_HEALTH_URL}" >/dev/null
  curl --fail --silent --show-error --max-time 20 "${PUBLIC_HEALTH_URL}" >/dev/null
  python3 "${CHECK_SERVICES}" rakazo
}

rollback_deploy() {
  local override_backup="$1" previous_image="$2" migrations="$3"
  log "Deploy failed; rolling back to ${previous_image}"
  if ((DRY_RUN)); then
    plan "restore ${override_backup}"
    exit 1
  fi
  cp "${override_backup}" "${COMPOSE_DIR}/${COMPOSE_OVERRIDE[0]}"
  run_migrate "${migrations}"
  roll_forward
  if health_ok; then
    log "Rollback to ${previous_image} succeeded"
  else
    log "Rollback to ${previous_image} completed but health checks still failing"
  fi
  exit 1
}

prune_images() {
  plan "keep the 2 newest ${IMAGE_REPO}:spark-main-* images; docker builder prune"
  if ((DRY_RUN)); then
    return 0
  fi
  mapfile -t all_tags < <(
    sudo docker image ls --format '{{.Repository}}:{{.Tag}}' "${IMAGE_REPO}" |
      awk -v repo="${IMAGE_REPO}" '$0 ~ "^" repo ":spark-main-" { print $0 }'
  )
  local tag
  for tag in "${all_tags[@]:2}"; do
    [[ -n "${tag}" ]] || continue
    sudo docker rmi "${tag}" >/dev/null 2>&1 || true
  done
  sudo docker builder prune --force >/dev/null 2>&1 || true
}

main() {
  [[ -d "${COMPOSE_DIR}" ]] || { echo "COMPOSE_DIR ${COMPOSE_DIR} missing" >&2; exit 1; }
  resolve_compose_owner
  verify_helpers
  cd "${COMPOSE_DIR}"
  [[ -r .env && -r ${COMPOSE_OVERRIDE[0]} ]] || {
    echo "Missing .env or ${COMPOSE_OVERRIDE[0]} in ${COMPOSE_DIR}" >&2
    exit 1
  }

  resolve_public_health

  exec 9>"${LOCK_FILE}"
  if ! flock -n 9; then
    log "Another spark deploy holds ${LOCK_FILE}; exiting."
    exit 0
  fi

  local head deployed sha9 target_tag previous_tag migrations backup_stamp override_backup
  head="$(fetch_spark_head)"
  [[ "${head}" =~ ^[0-9a-f]{40}$ ]] || {
    log "Could not resolve ${GIT_BRANCH} on ${GIT_REMOTE}"
    exit 1
  }
  sha9="${head:0:9}"
  target_tag="spark-main-${sha9}"

  deployed="$(read_deployed_sha || true)"
  if [[ "${deployed}" == "${head}" ]]; then
    if health_ok; then
      plan "Already at ${head} (${target_tag}) and healthy."
      exit 0
    fi
    log "At ${head} but unhealthy; redeploying ${target_tag}."
  elif [[ -n "${deployed}" && "${deployed}" =~ ^[0-9a-f]{40}$ ]]; then
    if ! is_ancestor "${deployed}" "${head}"; then
      log "Refusing to deploy ${head}: not ahead of deployed ${deployed} on ${GIT_BRANCH}."
      exit 0
    fi
  fi

  previous_tag=""
  if grep -qE "image:[[:space:]]*${IMAGE_REPO}:" "${COMPOSE_OVERRIDE[0]}"; then
    previous_tag="$(grep -E "image:[[:space:]]*${IMAGE_REPO}:" "${COMPOSE_OVERRIDE[0]}" | head -n 1 | awk '{ print $2 }')"
  fi
  if ! migrations="$(resolve_deployed_migrations)"; then
    exit 1
  fi

  plan "deploy ${GIT_BRANCH} ${head} -> ${IMAGE_REPO}:${target_tag}"
  ghcr_login
  backup_stamp="$(backup_stack "${head}")"
  override_backup="${BACKUP_DIR}/${backup_stamp}.override.yml"
  write_rollback_script "${override_backup}" "${previous_tag:-unknown}" "${head}" "${migrations}"

  if ! pull_image "${target_tag}"; then
    log "Image ${IMAGE_REPO}:${target_tag} not available yet; waiting for CI."
    exit 0
  fi

  if ((DRY_RUN)); then
    update_override_images "${target_tag}"
    run_migrate "${migrations}"
    roll_forward
    health_ok
    prune_images
    plan "would record ${head} in ${STATE_FILE}"
    exit 0
  fi

  update_override_images "${target_tag}"
  if ! run_migrate "${migrations}"; then
    rollback_deploy "${override_backup}" "${previous_tag}" "${migrations}"
  fi
  if ! roll_forward; then
    rollback_deploy "${override_backup}" "${previous_tag}" "${migrations}"
  fi
  for _attempt in {1..30}; do
    if health_ok; then
      printf '%s\n' "${head}" >"${STATE_FILE}"
      chmod 600 "${STATE_FILE}"
      chown_for_compose_user "${STATE_FILE}"
      prune_images
      log "Deployed ${head} (${target_tag}) successfully."
      exit 0
    fi
    sleep 2
  done
  rollback_deploy "${override_backup}" "${previous_tag}" "${migrations}"
}

main "$@"