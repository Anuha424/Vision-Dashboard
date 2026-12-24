from concurrent import futures
import logging
import signal
import time

import grpc

from .config import load_settings
from .detector import ObjectDetector
from .pb import vision_pb2, vision_pb2_grpc
from .video import ensure_safe_path, iter_media_frames


logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s %(levelname)s %(message)s",
)
logger = logging.getLogger("vision-ml")


class VisionServiceServicer(vision_pb2_grpc.VisionServiceServicer):
    def __init__(self, detector: ObjectDetector, upload_dir: str, default_conf: float, default_step: int, max_frames: int) -> None:
        self._detector = detector
        self._upload_dir = upload_dir
        self._default_conf = default_conf
        self._default_step = default_step
        self._max_frames = max_frames

    def HealthCheck(self, request, context):
        return vision_pb2.HealthResponse(
            status="ok",
            model_name="yolov8n",
            model_loaded=self._detector.loaded,
        )

    def AnalyzeMedia(self, request, context):
        try:
            safe_path = ensure_safe_path(self._upload_dir, request.file_path)
        except (ValueError, FileNotFoundError) as exc:
            context.abort(grpc.StatusCode.INVALID_ARGUMENT, str(exc))
            return

        confidence = request.confidence_threshold if 0.0 < request.confidence_threshold <= 1.0 else self._default_conf
        sample_step = request.sample_every_n_frames if request.sample_every_n_frames > 0 else self._default_step

        last_frame_index = 0
        last_timestamp_ms = 0
        last_total_frames = 1

        try:
            for sampled in iter_media_frames(safe_path, request.mime_type, sample_step, self._max_frames):
                if not context.is_active():
                    logger.info("client cancelled job %s", request.job_id)
                    return

                started = time.perf_counter()
                detections = self._detector.detect_frame(sampled.image, confidence)
                elapsed_ms = int((time.perf_counter() - started) * 1000)

                last_frame_index = sampled.frame_index
                last_timestamp_ms = sampled.timestamp_ms
                last_total_frames = sampled.total_frames

                proto_objects = [
                    vision_pb2.DetectedObject(
                        class_name=item.class_name,
                        confidence=item.confidence,
                        bbox=vision_pb2.BoundingBox(
                            x=item.bbox.x,
                            y=item.bbox.y,
                            width=item.bbox.width,
                            height=item.bbox.height,
                        ),
                    )
                    for item in detections
                ]

                yield vision_pb2.FrameDetection(
                    job_id=request.job_id,
                    frame_index=sampled.frame_index,
                    timestamp_ms=sampled.timestamp_ms,
                    progress=sampled.progress,
                    total_frames=sampled.total_frames,
                    processing_ms=elapsed_ms,
                    objects=proto_objects,
                    completed=False,
                )

            yield vision_pb2.FrameDetection(
                job_id=request.job_id,
                frame_index=last_frame_index,
                timestamp_ms=last_timestamp_ms,
                progress=100.0,
                total_frames=last_total_frames,
                processing_ms=0,
                objects=[],
                completed=True,
            )
        except Exception as exc:
            logger.exception("analysis failed for job %s", request.job_id)
            context.abort(grpc.StatusCode.INTERNAL, str(exc))


def serve() -> None:
    settings = load_settings()
    logger.info("loading model from %s", settings.model_path)
    detector = ObjectDetector(settings.model_path)
    logger.info("model loaded")

    server = grpc.server(futures.ThreadPoolExecutor(max_workers=settings.max_workers))
    vision_pb2_grpc.add_VisionServiceServicer_to_server(
        VisionServiceServicer(
            detector=detector,
            upload_dir=settings.upload_dir,
            default_conf=settings.default_confidence,
            default_step=settings.sample_every_n_frames,
            max_frames=settings.max_frames,
        ),
        server,
    )
    address = f"{settings.grpc_host}:{settings.grpc_port}"
    server.add_insecure_port(address)
    server.start()
    logger.info("ml grpc server listening on %s", address)

    def handle_signal(signum, frame):
        logger.info("stopping grpc server on signal %s", signum)
        server.stop(grace=5)

    signal.signal(signal.SIGINT, handle_signal)
    signal.signal(signal.SIGTERM, handle_signal)
    server.wait_for_termination()


if __name__ == "__main__":
    serve()
