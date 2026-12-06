# syntax=docker/dockerfile:1
# Ultra-lightweight 2-stage build for Patrakosh Go API (~15 MB image, <40 MB idle RAM)

FROM golang:1.26-alpine AS builder
WORKDIR /src

COPY go.mod go.sum ./
RUN go mod download

COPY . .
RUN CGO_ENABLED=0 GOOS=linux go build -trimpath -ldflags="-s -w" -o /out/patrakosh-server ./cmd/server

FROM alpine:3.21
RUN apk add --no-cache ca-certificates && adduser -D -H -u 10001 patrakosh

WORKDIR /app
COPY --from=builder /out/patrakosh-server /app/patrakosh-server

USER patrakosh
EXPOSE 8080

ENTRYPOINT ["/app/patrakosh-server"]
