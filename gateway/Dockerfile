FROM golang:1.23-bookworm AS builder

RUN apt-get update && apt-get install -y --no-install-recommends protobuf-compiler && rm -rf /var/lib/apt/lists/*
RUN go install google.golang.org/protobuf/cmd/protoc-gen-go@v1.36.2 && go install google.golang.org/grpc/cmd/protoc-gen-go-grpc@v1.5.1

WORKDIR /src

COPY gateway/go.mod ./gateway/
COPY proto/vision.proto ./proto/vision.proto
COPY gateway ./gateway

RUN mkdir -p ./gateway/internal/pb && \
    protoc -I ./proto \
      --go_out=./gateway/internal/pb --go_opt=paths=source_relative \
      --go-grpc_out=./gateway/internal/pb --go-grpc_opt=paths=source_relative \
      ./proto/vision.proto

WORKDIR /src/gateway
RUN go mod tidy && CGO_ENABLED=0 GOOS=linux go build -o /out/gateway ./cmd/server

FROM alpine:3.21

RUN adduser -D -u 10001 appuser
WORKDIR /app

COPY --from=builder /out/gateway /app/gateway
COPY web /app/web
COPY PATCHS.TXT /app/PATCHS.TXT

RUN mkdir -p /data/uploads && chown -R appuser:appuser /data/uploads /app

USER appuser
EXPOSE 8080

ENTRYPOINT ["/app/gateway"]
