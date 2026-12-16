# Panelytics — one image serving the React frontend and the Spring Boot API from
# the same origin. Build from the repo root:  docker build -t panelytics .
# Configuration is environment-only; see DEPLOYMENT.md and .env.example.

# --- 1. Frontend (Vite) ------------------------------------------------------
FROM node:22-alpine AS frontend
WORKDIR /build/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY frontend/ ./
RUN npm run build

# --- 2. Backend (Maven), with the frontend bundled as static resources ---------
FROM maven:3.9-eclipse-temurin-21 AS backend
WORKDIR /build/backend
COPY backend/pom.xml ./
RUN mvn -B -q dependency:go-offline
COPY backend/src ./src
COPY --from=frontend /build/frontend/dist ./src/main/resources/static
# Tests run in CI (.github/workflows/ci.yml), not in the image build.
RUN mvn -B -q -DskipTests package

# --- 3. Runtime ------------------------------------------------------------------
FROM eclipse-temurin:21-jre-alpine
RUN addgroup -S panelytics && adduser -S -G panelytics panelytics
WORKDIR /app
COPY --from=backend /build/backend/target/panelytics-backend.jar app.jar
USER panelytics

ENV PORT=8080
# JVM flags live in an env var so a host can override them; render.yaml does,
# for Render's 512 MB free tier.
ENV JAVA_TOOL_OPTIONS="-XX:MaxRAMPercentage=75 -XX:+ExitOnOutOfMemoryError"
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=90s --retries=3 \
  CMD wget -qO /dev/null "http://127.0.0.1:${PORT}/actuator/health/liveness" || exit 1

# `docker run --rm -it panelytics hash-password` prints a PANELYTICS_USERS hash instead of starting the app.
ENTRYPOINT ["java", "-jar", "/app/app.jar"]
