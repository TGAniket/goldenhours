from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")
    database_url: str = "sqlite:///./goldenhour.db"
    jwt_secret: str = "dev-secret-change-me"
    cors_origins: str = "http://localhost:5173"
    access_token_minutes: int = 30
    refresh_token_days: int = 7
    osrm_base_url: str = "https://router.project-osrm.org"
    osrm_timeout_s: float = 4.0
    route_cache_ttl_s: int = 300
    resource_stale_minutes: int = 60


settings = Settings()
