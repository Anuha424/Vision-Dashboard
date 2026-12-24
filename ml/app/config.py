from dataclasses import dataclass
import os


@dataclass(frozen=True)
class Settings:
    grpc_host: str
    grpc_port: int
    model_path: str
    upload_dir: str
    default_confidence: float
    sample_every_n_frames: int
    max_workers: int
    max_frames: int


def load_settings() -> Settings:
    return Settings(
        grpc_host=os.getenv("ML_GRPC_HOST", "0.0.0.0"),
        grpc_port=int(os.getenv("ML_GRPC_PORT", "50051")),
        model_path=os.getenv("MODEL_PATH", "/models/yolov8n.pt"),
        upload_dir=os.path.realpath(os.getenv("UPLOAD_DIR", "/data/uploads")),
        default_confidence=float(os.getenv("DEFAULT_CONFIDENCE", "0.35")),
        sample_every_n_frames=max(1, int(os.getenv("SAMPLE_EVERY_N_FRAMES", "5"))),
        max_workers=max(1, int(os.getenv("GRPC_MAX_WORKERS", "4"))),
        max_frames=max(1, int(os.getenv("MAX_ANALYSIS_FRAMES", "300"))),
    )
