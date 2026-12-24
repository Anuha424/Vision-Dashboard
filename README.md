# Vision Dashboard

**Vision Dashboard** — это веб-сервис видеоаналитики для потокового распознавания объектов классов COCO на изображениях и видео с синхронной отрисовкой рамок поверх плеера на `<canvas>`, живым логом событий, счётчиками по классам и контролем состояния системы.

Документация ниже подробно отвечает на три вопроса: **зачем** устроен каждый компонент, **почему** выбраны конкретные технологии и **как** всё работает от загрузки файла до отрисовки рамок в браузере.

---

## Содержание

1. [Зачем нужен проект и как он устроен](#зачем-нужен-проект-и-как-он-устроен)
2. [Два контура работы](#два-контура-работы)
3. [Архитектура и поток данных](#архитектура-и-поток-данных)
4. [Пошаговый сценарий обработки файла](#пошаговый-сценарий-обработки-файла)
5. [Почему выбран именно этот стек](#почему-выбран-именно-этот-стек)
6. [Структура репозитория и роль каждого модуля](#структура-репозитория-и-роль-каждого-модуля)
7. [API и форматы событий](#api-и-форматы-событий)
8. [Конфигурация и переменные окружения](#конфигурация-и-переменные-окружения)
9. [Дизайн, анимации и точность координат рамок](#дизайн-анимации-и-точность-координат-рамок)
10. [Безопасность и отказоустойчивость](#безопасность-и-отказоустойчивость)
11. [Запуск и проверка](#запуск-и-проверка)
12. [Тестирование](#тестирование)
13. [Типовые проблемы и как их решать](#типовые-проблемы-и-как-их-решать)
14. [Как расширять проект](#как-расширять-проект)

---

## Зачем нужен проект и как он устроен

При анализе видеопотоков важно не просто получить финальный JSON через минуту ожидания, а видеть результаты **по мере обработки кадров**:

- пользователь загружает изображение (`JPEG`, `PNG`) или видео (`MP4 H.264`, `WebM`);
- сервер проверяет подлинность файла по содержимому (не доверяя расширению или заголовку браузера);
- модель по очереди обрабатывает кадры и немедленно отправляет детекции;
- браузер в реальном времени обновляет прогресс-бар, счётчики классов, журнал событий и рисует рамки точно по координатам объекта в нужный момент времени.

Такой подход превращает тяжёлую ML-операцию в понятный, отзывчивый интерфейс уровня коммерческого продукта.

---

## Два контура работы

В репозитории намеренно присутствуют два согласованных контура, чтобы проект можно было одновременно **проверить сразу в браузере** и **развернуть как полноценную микросервисную систему**:

| Контур | Где находится | Что используется | Зачем нужен |
| :--- | :--- | :--- | :--- |
| **Production-стек (Docker Compose)** | `/proto`, `/gateway`, `/ml`, `/web`, `docker-compose.yml` | Go (`net/http` + gRPC), Python (`grpcio`, Ultralytics YOLOv8n, OpenCV, CPU PyTorch), чистые HTML/CSS/ES-модули | Целевая микросервисная архитектура для локального или серверного запуска одной командой `docker compose up --build`. |
| **Интерактивный предпросмотр (AI Studio)** | `/src`, `server.ts`, `index.html` | React + Vite + Express + серверный Gemini Vision API (`gemini-helium`) | Позволяет тестировать реальную детекцию объектов прямо в среде AI Studio без Docker, Go и Python рантаймов. |

Оба контура реализуют одинаковый UX: загрузку с проверкой magic bytes, потоковую выдачу детекций по **Server-Sent Events (SSE)**, нормализованные координаты `bbox` (`0..1`), русский интерфейс с английскими COCO-метками и тёмную Bento-сетку.

---

## Архитектура и поток данных

### 1. Целевой микросервисный стек (Docker Compose)

```mermaid
flowchart LR
    Browser["Браузер\n/web (HTML, CSS, ES Modules)"]
    Gateway["Go Gateway\nnet/http + gRPC client\n:8080"]
    Volume[("Общий Docker Volume\n/data/uploads")]
    ML["Python ML Service\ngrpcio + YOLOv8n + OpenCV\n:50051"]

    Browser -->|"POST /api/upload\n(multipart/form-data)"| Gateway
    Gateway -->|"Проверка MIME и размера\nзапись файла"| Volume
    Gateway -->|"gRPC AnalyzeMedia\n(server streaming)"| ML
    ML -->|"Безопасное чтение кадров"| Volume
    ML -->|"FrameDetection\n(class, confidence, bbox, progress)"| Gateway
    Gateway -->|"SSE GET /api/stream/{jobId}\n(status, detection, complete, error)"| Browser
    Browser -->|"GET /api/media/{fileId}"| Gateway
```

### 2. Интерактивный веб-предпросмотр (AI Studio)

```mermaid
flowchart LR
    UI["React Bento UI\nPlayer + Canvas + Log"]
    Express["Express Server\nserver.ts :3000"]
    Vision["Gemini Vision API\ngemini-helium (JSON Schema)"]

    UI -->|"POST /api/validate-upload\n(magic bytes check)"| Express
    UI -->|"POST /api/analyze/stream\n(кадры JPEG/PNG)"| Express
    Express -->|"ai.interactions.create\nstore: false"| Vision
    Vision -->|"box_2d [ymin, xmin, ymax, xmax]\n+ label + confidence"| Express
    Express -->|"SSE stream\n(status, detection, complete, error)"| UI
```

### 3. Последовательность одной задачи анализа (Docker-стек)

```mermaid
sequenceDiagram
    participant U as Браузер
    participant G as Go Gateway
    participant V as Volume (/data/uploads)
    participant M as Python ML (YOLOv8n)

    U->>G: POST /api/upload (файл + порог confidence)
    G->>G: Проверка размера и magic bytes (JPEG/PNG/MP4/WebM)
    G->>V: Сохранение под безопасным случайным ID
    G-->>U: 201 Created { jobId, fileId, mediaType }

    U->>G: GET /api/stream/{jobId} (EventSource)
    G-->>U: event: status (processing)
    G->>M: gRPC AnalyzeMedia(job_id, file_path, mime_type, conf, step)

    loop Для каждого выбранного кадра
        M->>V: Проверка пути и чтение кадра через OpenCV
        M->>M: Инференс YOLOv8n на CPU
        M-->>G: FrameDetection (objects, timestamp_ms, progress)
        G-->>U: event: detection (JSON)
        U->>U: Обновление прогресса, счётчиков, лога и canvas
    end

    M-->>G: FrameDetection (completed: true, progress: 100)
    G-->>U: event: complete
    G->>M: Закрытие потока (или отмена по context при разрыве)
```

---

## Пошаговый сценарий обработки файла

### В Docker-стеке (`/gateway` + `/ml` + `/web`)
1. Пользователь перетаскивает файл или выбирает его кнопкой **«Загрузить медиа»**.
2. Фронтенд отправляет `multipart/form-data` на `POST /api/upload`.
3. Go Gateway:
   - ограничивает тело запроса через `http.MaxBytesReader`;
   - считывает первые 512 байт и определяет настоящий формат по сигнатуре (magic bytes), а не по имени файла;
   - генерирует случайный hex-идентификатор и сохраняет файл строго внутри `UPLOAD_DIR` (`/data/uploads`);
   - возвращает метаданные задачи (`jobId`, `fileId`, `mediaType`, `sizeBytes`).
4. Браузер подставляет `/api/media/{fileId}` в `<img>` или `<video>` и открывает `EventSource` к `GET /api/stream/{jobId}`.
5. Go Gateway открывает server-streaming gRPC-вызов `AnalyzeMedia` в Python ML-сервис.
6. Python ML-сервис:
   - подтверждает, что путь находится внутри `UPLOAD_DIR` через `os.path.realpath`;
   - для изображений декодирует один кадр (`cv2.imread`);
   - для видео открывает `cv2.VideoCapture` и берёт каждый N-й кадр (`SAMPLE_EVERY_N_FRAMES`), ограничивая общее количество кадров (`MAX_ANALYSIS_FRAMES`);
   - прогоняет кадр через заранее загруженную при старте модель `YOLOv8n` на CPU;
   - переводит координаты из пикселей `[x1, y1, x2, y2]` в нормализованный формат `{ x, y, width, height }` от `0` до `1`;
   - немедленно отправляет `FrameDetection` обратно в Go.
7. Go пересылает каждое сообщение в браузер как SSE-событие `detection`, а в конце — `complete`.
8. Если пользователь закрыл вкладку или нажал **«Остановить»**, Go отменяет `context.Context` gRPC-вызова, а Python проверяет `context.is_active()` и сразу прекращает расчёт оставшихся кадров.
9. Браузер рисует рамки на `<canvas>`, сверяя `video.currentTime` с `timestampMs` ближайшего обработанного кадра.

### В интерактивном предпросмотре (`/src` + `server.ts`)
1. Пользователь выбирает одну из трёх тестовых сцен или загружает собственный файл.
2. Загруженный файл сначала проверяется сервером через `POST /api/validate-upload` (лимит 25 МБ + magic bytes + безопасное временное хранение с автоочисткой).
3. Для изображений кадр сжимается до максимум `1024px` по длинной стороне; для видео браузер аккуратно извлекает до 8 равномерно распределённых кадров через скрытые `<video>` и `<canvas>`.
4. `POST /api/analyze/stream` по одному отправляет кадры в серверный `GoogleGenAI` (`gemini-helium`, `store: false`, строгая JSON-схема), получает координаты `box_2d` в шкале `0..1000`, переводит их в `{ x, y, width, height }` (`0..1`) и потоково отдаёт через SSE.

---

## Почему выбран именно этот стек

### Почему Go (`net/http`) для шлюза
- **Без лишних фреймворков**: стандартная библиотека Go 1.23 уже умеет маршрутизацию по методам и параметрам пути (`GET /api/stream/{jobId}`), `http.Flusher` для SSE, `http.ServeContent` с поддержкой `Range`-запросов для перемотки видео и `http.MaxBytesReader`.
- **Лёгкая конкурентность**: каждый открытый SSE-поток — это дешёвая горутина, поэтому шлюз спокойно держит множество одновременных клиентов.
- **Прозрачная отмена**: `r.Context()` автоматически пробрасывается в gRPC-вызов и в `server.Shutdown(ctx)` при остановке контейнера.
- **Компактный образ**: многоэтапная сборка даёт один статический бинарник поверх `alpine:3.21`.

### Почему Python + YOLOv8n + OpenCV на CPU для ML-сервиса
- **Зрелая экосистема CV**: Ultralytics YOLOv8n и OpenCV дают готовый инференс по 80 классам COCO без ручного написания препроцессинга и NMS.
- **Модель загружается один раз при старте**: объект `ObjectDetector` создаётся в `serve()` до открытия gRPC-порта, поэтому запросы не тратят секунды на холодную загрузку весов.
- **Предсказуемый запуск без GPU**: образ `ml/Dockerfile` ставит CPU-сборку PyTorch (`download.pytorch.org/whl/cpu`), поэтому проект работает на любом ноутбуке и сервере без CUDA-драйверов.
- **Веса скачиваются во время сборки образа**: первый запуск контейнера не падает из-за отсутствия интернета или долгой инициализации при запросе.

### Почему gRPC (server streaming), а не REST-поллинг
- **Строгий контракт**: `proto/vision.proto` является единым источником истины для Go и Python; несоответствия полей отлавливаются на этапе сборки Docker, а не в рантайме.
- **Автогенерация при сборке**: `protoc` компилирует Go- и Python-стабы прямо внутри `Dockerfile`, поэтому в репозитории нет мусора из автогенерируемого кода.
- **Потоковая передача без накладных расходов**: один HTTP/2-канал доставляет каждый готовый кадр мгновенно, без постоянных опрашивающих запросов.

### Почему SSE вместо WebSockets
- Для телеметрии «сервер → браузер» двусторонний сокет не нужен: загрузка и управление идут обычным HTTP, а поток результатов — по SSE.
- SSE работает поверх стандартного HTTP, дружелюбен к reverse proxy (`X-Accel-Buffering: no`) и поддерживает штатный `EventSource` / `fetch` streaming.

### Почему общий Docker Volume вместо передачи видео по gRPC
- Видеофайлы могут весить десятки мегабайт. Передавать их сырым потоком через gRPC неэффективно и лишне нагружает память.
- Вместо этого Go один раз пишет файл в общий volume `/data/uploads`, а Python получает короткий путь и читает кадры последовательно через OpenCV.

### Почему чистый фронтенд (`/web`) без сборщиков
- В production-контуре интерфейс не требует `node_modules`, Webpack или Vite: Go напрямую раздаёт статику из `/app/web`.
- Код разбит на понятные ES-модули с одной ответственностью (`api`, `state`, `overlay`, `ui`, `main`) и дизайн-токенами в CSS-переменных.

---

## Структура репозитория и роль каждого модуля

### `/proto`
- `vision.proto` — контракт `VisionService` с RPC `AnalyzeMedia` (server streaming) и `HealthCheck`, а также сообщениями `AnalyzeRequest`, `FrameDetection`, `DetectedObject`, `BoundingBox`.

### `/gateway` (Go)
- `cmd/server/main.go` — точка входа: загрузка env-конфига, инициализация хранилища, подключение к gRPC, запуск HTTP-сервера и `graceful shutdown` по `SIGINT`/`SIGTERM`.
- `internal/config/config.go` — чтение и строгая валидация переменных окружения (таймауты, лимиты, пороги, шаг сэмплирования).
- `internal/storage/storage.go` — сохранение файлов с определением MIME по magic bytes, ограничением размера, случайными hex-идентификаторами и защитой от path traversal.
- `internal/service/analyzer.go` — доменные типы и интерфейс `AnalyzerClient`, отделяющий HTTP-слой от конкретного gRPC-транспорта (благодаря этому обработчики легко тестируются без запущенного ML-сервиса).
- `internal/mlclient/client.go` — реализация `AnalyzerClient` поверх сгенерированного `pb.VisionServiceClient`.
- `internal/handler/handler.go` — маршруты `net/http`, заголовки безопасности (`X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`), SSE-стриминг и раздача `/api/media/{fileId}` через `http.ServeContent`.
- `internal/handler/handler_test.go` — модульные тесты на проверку health, загрузки JPEG, SSE-потока, отказа на неподдерживаемый MIME (`415`), превышения размера (`413`) и попытки path traversal.
- `Dockerfile` — многоэтапная сборка с генерацией proto-кода и запуском от непривилегированного пользователя `appuser`.

### `/ml` (Python)
- `app/config.py` — загрузка настроек из env (`Settings` dataclass).
- `app/detector.py` — класс `ObjectDetector`: одноразовая загрузка `YOLOv8n`, фильтрация по порогу `confidence`, нормализация координат в `[0..1]` с clamping и сортировка по убыванию уверенности.
- `app/video.py` — `ensure_safe_path` (защита от выхода за пределы `UPLOAD_DIR`) и генератор `iter_media_frames` для изображений и видео с подсчётом `timestamp_ms` и `progress`.
- `app/server.py` — gRPC-сервер `VisionServiceServicer` с проверкой `context.is_active()` для отмены и корректной остановкой по `SIGINT`/`SIGTERM`.
- `tests/test_detector.py` — `pytest`-тесты нормализации, фильтрации по уверенности, clamping выходящих за кадр боксов и пустых ответов модели.
- `Dockerfile` — CPU PyTorch образ, генерация Python proto-кода, предзагрузка весов `yolov8n.pt`, запуск от `appuser`.

### `/web` (чистый фронтенд без сборщиков)
- `index.html` — семантическая разметка Bento-сетки.
- `css/tokens.css` — все дизайн-токены (фон `#0f1115`, поверхности, обводки `rgba(255,255,255,0.1)`, радиусы, шрифты, кривые анимации).
- `css/layout.css` — адаптивная раскладка на CSS Grid и Flexbox от `360px` до `1440px+`.
- `css/components.css` — стили карточек, плеера, счётчиков, таблицы лога, прогресс-бара, анимации только через `transform` и `opacity` + поддержка `prefers-reduced-motion`.
- `js/api.js` — вызовы `fetch` и подписка на `EventSource`.
- `js/state.js` — централизованное состояние UI и агрегация счётчиков по классам.
- `js/overlay.js` — математика `object-contain`, подбор ближайшего кадра по времени и отрисовка рамок на `<canvas>` с учётом `devicePixelRatio`.
- `js/ui.js` — обновление DOM исключительно через безопасный `textContent` (без `innerHTML`).
- `js/main.js` — связывание событий интерфейса, drag-and-drop, перемотки по клику в логе и отмены потока.

### Интерактивный предпросмотр AI Studio
- `server.ts` — Express-сервер с Vite middleware в dev-режиме, маршрутами `/api/health`, `/api/validate-upload` и `/api/analyze/stream` (вызывает `gemini-helium` через `@google/genai`).
- `src/` — модульные React-компоненты (`MediaViewport`, `ClassCountersCard`, `ProgressCard`, `EventLogCard`, `SystemStatusCard`, `DockerStackView`), утилиты извлечения кадров видео (`src/media.ts`), SSE-клиент (`src/api.ts`) и три сгенерированные тестовые сцены.

### Инфраструктура
- `docker-compose.yml` — оркестрация сервисов `ml` и `gateway` и общего volume `uploads`.
- `.env.example` — шаблон всех переменных окружения без секретов.
- `Makefile` — короткие команды для сборки, запуска, логов и тестов.

---

## API и форматы событий

### Docker-стек (Go Gateway, порт `8080`)

| Метод и путь | Назначение | Ответ |
| :--- | :--- | :--- |
| `GET /api/health` | Проверка доступности Gateway и gRPC ML-сервиса | `200 OK` с `{ status, gateway, mlStatus, modelName, modelLoaded, maxUploadBytes }` или `503` если ML недоступен |
| `POST /api/upload` | Загрузка `multipart/form-data` (поля `file` и опционально `confidence`) | `201 Created` с `{ jobId, fileId, mimeType, mediaType, sizeBytes, confidence }` |
| `GET /api/stream/{jobId}` | SSE-поток результатов анализа | События `status`, `detection`, `complete`, `error` |
| `GET /api/media/{fileId}` | Раздача загруженного фото или видео с поддержкой `Range` | Бинарный поток файла (`400` на неверный ID, `404` если отсутствует) |

Пример SSE-события `detection`:

```text
event: detection
data: {"jobId":"a1b2c3...","frameIndex":2,"timestampMs":400,"progress":33.3,"totalFrames":6,"processingMs":142,"objects":[{"className":"person","confidence":0.91,"bbox":{"x":0.14,"y":0.22,"width":0.18,"height":0.54}}],"completed":false}
```

### Веб-предпросмотр (Express, порт `3000`)

| Метод и путь | Назначение |
| :--- | :--- |
| `GET /api/health` | Статус сервера, наличие API-ключа, модель, лимит загрузки и счётчик выполненных проверок |
| `POST /api/validate-upload` | Бинарная проверка загруженного файла по magic bytes и размеру |
| `POST /api/analyze/stream` | Принимает массив подготовленных JPEG/PNG-кадров и стримит SSE-события `status`, `detection`, `complete`, `error` |

---

## Конфигурация и переменные окружения

Все настройки задаются через переменные окружения (значения по умолчанию указаны в `.env.example`):

| Переменная | По умолчанию | Где используется | Назначение |
| :--- | :--- | :--- | :--- |
| `GATEWAY_PORT` | `8080` | `docker-compose.yml` | Внешний порт Go Gateway на хосте |
| `HTTP_ADDR` | `:8080` | Go Gateway | Адрес прослушивания HTTP-сервера |
| `ML_GRPC_HOST` | `0.0.0.0` | Python ML | Хост привязки gRPC-сервера |
| `ML_GRPC_PORT` | `50051` | Python ML | Порт gRPC-сервера |
| `ML_GRPC_ADDR` | `ml:50051` | Go Gateway | Адрес ML-сервиса внутри Docker-сети |
| `MODEL_PATH` | `/models/yolov8n.pt` | Python ML | Путь к весам модели YOLO |
| `UPLOAD_DIR` | `/data/uploads` | Go + Python | Общая директория загруженных файлов |
| `MAX_UPLOAD_BYTES` | `52428800` | Go Gateway | Лимит размера загружаемого файла (50 МБ) |
| `HTTP_TIMEOUT_SECONDS` | `30` | Go Gateway | Таймаут чтения HTTP-заголовков |
| `ANALYSIS_TIMEOUT_SECONDS` | `300` | Go Gateway | Максимальное время одного SSE-анализа |
| `SHUTDOWN_TIMEOUT_SECONDS` | `10` | Go Gateway | Время на корректную остановку сервера |
| `DEFAULT_CONFIDENCE` | `0.35` | Go + Python | Порог уверенности по умолчанию |
| `SAMPLE_EVERY_N_FRAMES` | `5` | Go + Python | Обрабатывать каждый N-й кадр видео |
| `GRPC_MAX_WORKERS` | `4` | Python ML | Размер пула потоков gRPC-сервера |
| `MAX_ANALYSIS_FRAMES` | `300` | Python ML | Ограничение максимального числа кадров за задачу |
| `GEMINI_API_KEY` | — | `server.ts` | Серверный ключ API для интерактивного предпросмотра AI Studio |
| `APP_URL` | — | `server.ts` | Публичный URL среды предпросмотра |

---

## Дизайн, анимации и точность координат рамок

- **Bento-сетка**: одна строка шапки + доминирующая зона плеера (`8/12`), правая колонка со счётчиками классов и статусом системы (`4/12`), нижний ряд с прогрессом (`5/12`) и живым логом (`7/12`). На узких экранах (от `360px`) все карточки плавно складываются в одну колонку.
- **Тёмная тема**: фон `#0f1115`, карточки `#151820` с обводкой `1px solid rgba(255, 255, 255, 0.1)`, все параметры вынесены в CSS custom properties.
- **Анимации без просадок FPS**: анимируются только compositor-свойства `transform` и `opacity`:
  - появление строк лога (`translateY(-6px) → 0`, `opacity: 0 → 1`);
  - пульсирующий индикатор `Live` (активен только пока идёт обработка);
  - прогресс-бар и полосы распределения классов через `transform: scaleX(...)`.
  - При включённом `prefers-reduced-motion` анимации автоматически отключаются.
- **Точное совпадение рамок**: видео и изображения отображаются с `object-fit: contain`. Функция `computeContainRect` рассчитывает реальный прямоугольник отрисованного медиа внутри контейнера (с учётом чёрных полей letterbox/pillarbox) и масштабирует нормализованные координаты `0..1` точно в пиксели `<canvas>` с учётом `window.devicePixelRatio`.

---

## Безопасность и отказоустойчивость

- **Проверка MIME по содержимому**: и Go Gateway, и Express-сервер читают сигнатуры первых байт файла (`FF D8 FF` для JPEG, `89 50 4E 47 0D 0A 1A 0A` для PNG, `ftyp` для MP4, `1A 45 DF A3` для WebM). Подделка расширения вроде `script.jpg` отклоняется с кодом `415`.
- **Защита от path traversal**: имена сохранённых файлов генерируются случайно (строгий regex), а перед любым открытием путь нормализуется и проверяется на строгое вхождение внутрь `UPLOAD_DIR` (в Go через `filepath.Abs` + префикс с разделителем, в Python через `os.path.realpath`).
- **Лимиты ресурсов**: ограничение размера файла при загрузке, лимит кадров при анализе видео, явные таймауты HTTP/gRPC/модели.
- **Отмена и graceful shutdown**: закрытие SSE-потока прерывает обработку на бэкенде; оба сервиса корректно перехватывают `SIGINT` и `SIGTERM`.
- **Безопасный рендеринг**: в чистом `/web` используется только `textContent`, в React — стандартное экранирование JSX (без вставки сырого HTML).
- **Секреты остаются на сервере**: `GEMINI_API_KEY` используется только в `server.ts` и никогда не попадает в браузер.
- **Запуск от непривилегированного пользователя**: контейнеры `gateway` и `ml` работают под пользователем `appuser` (UID `10001`).

---

## Запуск и проверка

### Запуск Docker-стека (одной командой)

```bash
cp .env.example .env
docker compose up --build
```

Откройте `http://localhost:8080`. Проверка состояния:

```bash
curl http://localhost:8080/api/health
```

Остановка и очистка временного volume:

```bash
docker compose down -v
```

### Команды через Makefile

```bash
make up
make build
make logs
make down
```

### Запуск веб-предпросмотра (Node.js)

```bash
npm install
npm run dev
```

Проверка сборки и типов:

```bash
npm run lint
npm run build
```

---

## Тестирование

### Go Gateway (обработчики HTTP/SSE)

Покрываются `/api/health`, загрузка валидного JPEG и потоковая выдача SSE, отказ на неподдерживаемый MIME (`415`), превышение размера (`413`) и попытка path traversal:

```bash
cd gateway
go test -v ./internal/handler/...
```

(После генерации gRPC-стабов или внутри сборки Docker можно запускать `go test -v ./...`.)

### Python ML-сервис (детектор)

Покрываются нормализация координат, фильтрация по `confidence`, clamping рамок за пределами кадра и обработка пустых результатов:

```bash
cd ml
pytest -v
```

Запуск всех тестов через `Makefile`:

```bash
make test
```

---

## Типовые проблемы и как их решать

- **Статус `mlStatus: unreachable` после запуска Compose**: ML-сервис ещё загружает веса `YOLOv8n` при старте. Подождите 5–10 секунд и нажмите «Обновить» в карточке статуса или посмотрите `docker compose logs -f ml`.
- **Видео не воспроизводится в браузере (чёрный экран или ошибка декодирования)**: часть MP4-файлов закодирована в H.265/HEVC. Перекодируйте видео в H.264:
  ```bash
  ffmpeg -i input.mp4 -c:v libx264 -pix_fmt yuv420p -movflags +faststart output.mp4
  ```
- **Медленная обработка длинного видео на CPU**: увеличьте `SAMPLE_EVERY_N_FRAMES` (например, `10` или `15`) и при необходимости уменьшите `MAX_ANALYSIS_FRAMES` в `.env`.
- **Ошибка `413` при загрузке**: увеличьте `MAX_UPLOAD_BYTES` в `.env` и перезапустите `docker compose up`.
- **В интерактивном предпросмотре ошибка доступа к API**: проверьте, что `GEMINI_API_KEY` задан в настройках среды выполнения.

---

## Как расширять проект

- **Более точная модель**: замените `/models/yolov8n.pt` в `ml/Dockerfile` и `MODEL_PATH` на `yolov8s.pt` или `yolov8m.pt` (или подключите собственные обученные веса YOLO).
- **GPU-ускорение**: в `ml/Dockerfile` замените CPU-индекс PyTorch на CUDA-сборку, добавьте `device="0"` в `ml/app/detector.py` и проброс GPU в `docker-compose.yml`.
- **История запусков и отчёты**: добавьте базу данных (например, PostgreSQL) на стороне Go Gateway для сохранения результатов `FrameDetection` и экспорта JSON/CSV.
- **RTSP-потоки и камеры**: расширьте `vision.proto` новым источником `stream_url` и читайте его через `cv2.VideoCapture` в отдельном воркере.
- **Очистка загруженных файлов**: добавьте фоновую горутину с тикером в Go Gateway, удаляющую файлы старше заданного TTL из `/data/uploads`.
