from functools import lru_cache
from pathlib import Path

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class CollectorSettings(BaseSettings):
    youtube_api_key: str = Field(..., alias="YOUTUBE_API_KEY")
    gemini_api_key: str = Field(..., alias="GEMINI_API_KEY")
    gemini_model: str = Field("gemini-3.8-flash", alias="GEMINI_MODEL")
    openai_api_key: str | None = Field(None, alias="OPENAI_API_KEY")
    openai_text_model: str = Field("gpt-6-luna", alias="OPENAI_TEXT_MODEL")
    original_songs_path: str = Field(str(Path(__file__).resolve().parents[1] / "public" / "original-songs.json"), alias="ORIGINAL_SONGS_PATH")
    channels_path: str = Field(
        str(Path(__file__).resolve().parents[1] / "public" / "channels.json"),
        alias="CHANNELS_PATH",
    )
    local_store_path: str = Field(
        str(Path(__file__).resolve().parents[1] / "data" / "collector-store.json"),
        alias="LOCAL_STORE_PATH",
    )
    public_data_dir: str = Field(
        str(Path(__file__).resolve().parents[1] / "public" / "data"),
        alias="PUBLIC_DATA_DIR",
    )

    model_config = SettingsConfigDict(
        env_file=".env",
        extra="ignore",
    )


@lru_cache
def get_collector_settings() -> CollectorSettings:
    return CollectorSettings()
