# syntax=docker/dockerfile:1
#
# The notification service as a container image:
#   docker build -t authcore-notification .
# Runs with the prod profile, so every setting must come from the environment (see
# README.md). Health checks and metrics on 8082; keep that port inside your network.
#
# The tests don't run here: they need Docker themselves. CI runs them before building.

# ---- build ----
FROM --platform=$BUILDPLATFORM eclipse-temurin:25-jdk AS build
WORKDIR /build

# Dependencies first: they change less often than the code, so this layer stays cached.
COPY .mvn/ .mvn/
COPY mvnw pom.xml ./
RUN chmod +x mvnw
RUN --mount=type=cache,target=/root/.m2 ./mvnw -B -q dependency:go-offline

COPY src/ src/
RUN --mount=type=cache,target=/root/.m2 ./mvnw -B -q package -DskipTests \
    && mv target/notification-*.jar app.jar

RUN java -Djarmode=tools -jar app.jar extract --layers --launcher --destination extracted

# ---- run ----
FROM eclipse-temurin:25-jre

# Never as root.
RUN groupadd --system app && useradd --system --gid app --no-create-home app
WORKDIR /app

COPY --from=build /build/extracted/dependencies/ ./
COPY --from=build /build/extracted/spring-boot-loader/ ./
COPY --from=build /build/extracted/snapshot-dependencies/ ./
COPY --from=build /build/extracted/application/ ./

USER app
ENV SPRING_PROFILES_ACTIVE=prod
EXPOSE 8082

# Healthy once it's ready for work (/actuator/health/readiness on the management port), for
# "docker ps" and Compose's depends_on: service_healthy. Kubernetes and ECS use their own
# probes instead. The image has no curl: bash's /dev/tcp sends the request.
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --retries=3 \
    CMD ["bash", "-c", "exec 3<>/dev/tcp/127.0.0.1/${MANAGEMENT_PORT:-8082} && printf 'GET /actuator/health/readiness HTTP/1.0\\r\\nHost: localhost\\r\\n\\r\\n' >&3 && head -n 1 <&3 | grep -q ' 200 '"]

ENTRYPOINT ["java", "-XX:MaxRAMPercentage=75", "org.springframework.boot.loader.launch.JarLauncher"]
