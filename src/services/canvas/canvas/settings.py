"""Canvas service configuration (Conventions §8, design doc 03 §6)."""

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(extra="ignore")

    app_env: str = "local"
    log_level: str = "info"

    # Demo mode (D58). Read and validated; nothing here acts on it yet — the
    # read-only rule is the `viewer` role's, in every mode (later issues build on this).
    demo_mode: bool = False

    postgres_dsn: str

    # R1 is configured but nothing is cached in it yet — there is no hot-document
    # cache (doc 03 §4.1); R2 is the relay backplane. Canvas produces no jobs, so it
    # has no R3 connection.
    redis_cache_url: str
    redis_realtime_url: str

    auth_issuer: str
    auth_audience: str = "collabhub"
    auth_internal_audience: str = "collabhub-internal"
    auth_jwks_url: str

    # Empty installs no CORS middleware at all (Conventions §5.6). In Compose the
    # SPA is another origin and calls Canvas directly.
    cors_allowed_origins: list[str] = []

    # The log folds into `document_state` at this many rows, and when a join finds a
    # log (plan decision 3). There is no timer.
    canvas_snapshot_every_updates: int = 200
    # python-socketio's own defaults, made settable: the journey drops the network
    # and needs the server to notice in seconds, not in 45.
    canvas_socket_ping_interval_seconds: int = 25
    canvas_socket_ping_timeout_seconds: int = 20
    canvas_max_doc_bytes: int = 26_214_400
    # A client rule: the SPA mirrors this value (`awarenessClient.ts`, plan decision 17) and
    # Canvas reads it nowhere — presence keeps no state to time out.
    canvas_awareness_timeout_seconds: int = 30

    otel_exporter_otlp_endpoint: str | None = None
