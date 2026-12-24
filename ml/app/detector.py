from dataclasses import dataclass
from typing import Any, Callable, List


@dataclass(frozen=True)
class BoundingBox:
    x: float
    y: float
    width: float
    height: float


@dataclass(frozen=True)
class Detection:
    class_name: str
    confidence: float
    bbox: BoundingBox


def _clamp01(value: float) -> float:
    if value < 0.0:
        return 0.0
    if value > 1.0:
        return 1.0
    return value


class ObjectDetector:
    def __init__(
        self,
        model_path: str,
        model_loader: Callable[[str], Any] | None = None,
    ) -> None:
        self.model_path = model_path
        if model_loader is None:
            from ultralytics import YOLO

            self._model = YOLO(model_path)
        else:
            self._model = model_loader(model_path)
        self.loaded = True

    def detect_frame(
        self,
        frame: Any,
        confidence_threshold: float = 0.35,
    ) -> List[Detection]:
        height, width = frame.shape[:2]
        if width <= 0 or height <= 0:
            return []

        results = self._model.predict(
            source=frame,
            conf=max(0.01, min(1.0, float(confidence_threshold))),
            verbose=False,
            device="cpu",
        )
        detections: List[Detection] = []
        for result in results:
            names = getattr(result, "names", {}) or {}
            boxes = getattr(result, "boxes", None)
            if boxes is None:
                continue
            xyxy_list = boxes.xyxy.tolist()
            conf_list = boxes.conf.tolist()
            cls_list = boxes.cls.tolist()
            for xyxy, conf, cls_id in zip(xyxy_list, conf_list, cls_list):
                score = float(conf)
                if score < confidence_threshold:
                    continue
                x1, y1, x2, y2 = [float(v) for v in xyxy]
                nx = _clamp01(x1 / width)
                ny = _clamp01(y1 / height)
                nw = _clamp01((x2 - x1) / width)
                nh = _clamp01((y2 - y1) / height)
                if nw <= 0.0 or nh <= 0.0:
                    continue
                class_idx = int(cls_id)
                label = str(names.get(class_idx, str(class_idx)))
                detections.append(
                    Detection(
                        class_name=label,
                        confidence=round(_clamp01(score), 4),
                        bbox=BoundingBox(
                            x=round(nx, 4),
                            y=round(ny, 4),
                            width=round(nw, 4),
                            height=round(nh, 4),
                        ),
                    )
                )

        detections.sort(key=lambda item: item.confidence, reverse=True)
        return detections
