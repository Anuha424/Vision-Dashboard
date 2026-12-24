FROM python:3.11-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    YOLO_CONFIG_DIR=/tmp/ultralytics

RUN apt-get update && apt-get install -y --no-install-recommends \
    libglib2.0-0 \
    libgl1 \
    libgomp1 \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

RUN pip install --no-cache-dir --index-url https://download.pytorch.org/whl/cpu \
    torch==2.5.1 torchvision==0.20.1

COPY ml/requirements.txt ./requirements.txt
RUN pip install --no-cache-dir -r requirements.txt

COPY proto/vision.proto /proto/vision.proto
COPY ml/app ./app

RUN mkdir -p ./app/pb && \
    python -m grpc_tools.protoc \
      -I /proto \
      --python_out=./app/pb \
      --grpc_python_out=./app/pb \
      /proto/vision.proto && \
    touch ./app/pb/__init__.py && \
    sed -i 's/^import vision_pb2/from . import vision_pb2/' ./app/pb/vision_pb2_grpc.py

RUN mkdir -p /models /data/uploads && \
    python -c "from ultralytics import YOLO; YOLO('/models/yolov8n.pt')" && \
    useradd --create-home --uid 10001 appuser && \
    chown -R appuser:appuser /app /models /data/uploads

USER appuser
EXPOSE 50051

ENTRYPOINT ["python", "-m", "app.server"]
