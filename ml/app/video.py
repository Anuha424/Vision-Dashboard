from dataclasses import dataclass
import os
from typing import Iterator

import cv2


@dataclass(frozen=True)
class SampledFrame:
    frame_index: int
    timestamp_ms: int
    total_frames: int
    progress: float
    image: object


def ensure_safe_path(base_dir: str, candidate_path: str) -> str:
    real_base = os.path.realpath(base_dir)
    real_target = os.path.realpath(candidate_path)
    if not real_target.startswith(real_base + os.sep):
        raise ValueError("file path escapes upload directory")
    if not os.path.isfile(real_target):
        raise FileNotFoundError("media file not found")
    return real_target


def iter_media_frames(
    file_path: str,
    mime_type: str,
    sample_every_n: int,
    max_frames: int,
) -> Iterator[SampledFrame]:
    if mime_type.startswith("image/"):
        image = cv2.imread(file_path)
        if image is None:
            raise ValueError("unable to decode image")
        yield SampledFrame(
            frame_index=0,
            timestamp_ms=0,
            total_frames=1,
            progress=100.0,
            image=image,
        )
        return

    cap = cv2.VideoCapture(file_path)
    if not cap.isOpened():
        raise ValueError("unable to open video")

    try:
        fps = float(cap.get(cv2.CAP_PROP_FPS) or 25.0)
        if fps <= 0:
            fps = 25.0
        raw_total = int(cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0)
        step = max(1, sample_every_n)
        estimated = max(1, (raw_total + step - 1) // step) if raw_total > 0 else max_frames
        expected_total = min(estimated, max_frames)

        raw_index = 0
        yielded = 0
        while yielded < max_frames:
            ok, frame = cap.read()
            if not ok:
                break
            if raw_index % step == 0:
                timestamp_ms = int((raw_index / fps) * 1000)
                yielded += 1
                progress = min(100.0, round((yielded / max(1, expected_total)) * 100.0, 2))
                yield SampledFrame(
                    frame_index=yielded - 1,
                    timestamp_ms=timestamp_ms,
                    total_frames=expected_total,
                    progress=progress,
                    image=frame,
                )
            raw_index += 1
    finally:
        cap.release()
