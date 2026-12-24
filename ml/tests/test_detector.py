from types import SimpleNamespace
import numpy as np

from app.detector import ObjectDetector


class FakeTensor:
    def __init__(self, values):
        self._values = values

    def tolist(self):
        return self._values


class FakeModel:
    def __init__(self):
        self.calls = 0

    def predict(self, source, conf, verbose, device):
        self.calls += 1
        boxes = SimpleNamespace(
            xyxy=FakeTensor([[100.0, 50.0, 300.0, 250.0], [10.0, 10.0, 40.0, 40.0]]),
            conf=FakeTensor([0.92, 0.18]),
            cls=FakeTensor([0, 2]),
        )
        return [SimpleNamespace(names={0: "person", 2: "car"}, boxes=boxes)]


def test_detect_frame_normalizes_and_filters_confidence():
    fake_model = FakeModel()
    detector = ObjectDetector("yolov8n.pt", model_loader=lambda _: fake_model)
    frame = np.zeros((400, 800, 3), dtype=np.uint8)

    detections = detector.detect_frame(frame, confidence_threshold=0.5)

    assert len(detections) == 1
    assert detections[0].class_name == "person"
    assert detections[0].confidence == 0.92
    assert detections[0].bbox.x == 0.125
    assert detections[0].bbox.y == 0.125
    assert detections[0].bbox.width == 0.25
    assert detections[0].bbox.height == 0.5
    assert fake_model.calls == 1


def test_detect_frame_clamps_out_of_bounds_boxes():
    def loader(_):
        class OutOfBoundsModel:
            def predict(self, source, conf, verbose, device):
                boxes = SimpleNamespace(
                    xyxy=FakeTensor([[-20.0, -10.0, 500.0, 300.0]]),
                    conf=FakeTensor([0.85]),
                    cls=FakeTensor([2]),
                )
                return [SimpleNamespace(names={2: "car"}, boxes=boxes)]

        return OutOfBoundsModel()

    detector = ObjectDetector("yolov8n.pt", model_loader=loader)
    frame = np.zeros((200, 400, 3), dtype=np.uint8)

    detections = detector.detect_frame(frame, confidence_threshold=0.3)

    assert len(detections) == 1
    assert detections[0].class_name == "car"
    assert detections[0].bbox.x == 0.0
    assert detections[0].bbox.y == 0.0
    assert detections[0].bbox.width == 1.0
    assert detections[0].bbox.height == 1.0


def test_detect_frame_handles_empty_results():
    def loader(_):
        class EmptyModel:
            def predict(self, source, conf, verbose, device):
                return [SimpleNamespace(names={}, boxes=None)]

        return EmptyModel()

    detector = ObjectDetector("yolov8n.pt", model_loader=loader)
    frame = np.zeros((100, 100, 3), dtype=np.uint8)

    assert detector.detect_frame(frame, confidence_threshold=0.35) == []
