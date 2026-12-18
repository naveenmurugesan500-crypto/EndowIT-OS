from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    hf_token: str = ""
    hf_default_model: str = "Qwen/Qwen2.5-7B-Instruct"
    ai_service_shared_secret: str = ""

    class Config:
        env_file = ".env"
        extra = "ignore"


settings = Settings()
