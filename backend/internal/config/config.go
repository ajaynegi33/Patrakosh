package config

import (
	"bufio"
	"errors"
	"fmt"
	"os"
	"strconv"
	"strings"
	"time"
)

// ServerConfig holds validated runtime settings for the Patrakosh Go API.
type ServerConfig struct {
	AppEnvironment string
	ServerPort     int
	DatabaseURL    string
	AllowedOrigins []string
	SessionTTL     time.Duration
}

// Load reads configuration from environment variables, falling back to a local .env file if present.
func Load() (ServerConfig, error) {
	if err := loadDotEnvIfPresent(".env", "../.env"); err != nil {
		return ServerConfig{}, err
	}

	appEnvironment := getEnvOrDefault("APP_ENV", "development")

	portRaw := getEnvOrDefault("SERVER_PORT", "8080")
	serverPort, err := strconv.Atoi(portRaw)
	if err != nil || serverPort < 1 || serverPort > 65535 {
		return ServerConfig{}, fmt.Errorf("invalid SERVER_PORT %q: must be between 1 and 65535", portRaw)
	}

	databaseURL := strings.TrimSpace(os.Getenv("DATABASE_URL"))
	if databaseURL == "" {
		return ServerConfig{}, errors.New("DATABASE_URL is required (set in environment or local .env)")
	}

	allowedOrigins := parseCommaSeparatedList(getEnvOrDefault("ALLOWED_ORIGINS", "http://localhost:3000"))
	if len(allowedOrigins) == 0 {
		return ServerConfig{}, errors.New("ALLOWED_ORIGINS must contain at least one origin")
	}

	sessionTTLHoursRaw := getEnvOrDefault("SESSION_TTL_HOURS", "168")
	sessionTTLHours, err := strconv.Atoi(sessionTTLHoursRaw)
	if err != nil || sessionTTLHours < 1 || sessionTTLHours > 720 {
		return ServerConfig{}, fmt.Errorf("invalid SESSION_TTL_HOURS %q: must be between 1 and 720", sessionTTLHoursRaw)
	}

	return ServerConfig{
		AppEnvironment: appEnvironment,
		ServerPort:     serverPort,
		DatabaseURL:    databaseURL,
		AllowedOrigins: allowedOrigins,
		SessionTTL:     time.Duration(sessionTTLHours) * time.Hour,
	}, nil
}

func getEnvOrDefault(key string, fallback string) string {
	value := strings.TrimSpace(os.Getenv(key))
	if value == "" {
		return fallback
	}
	return value
}

func parseCommaSeparatedList(raw string) []string {
	parts := strings.Split(raw, ",")
	result := make([]string, 0, len(parts))
	for _, part := range parts {
		trimmed := strings.TrimRight(strings.TrimSpace(part), "/")
		if trimmed != "" {
			result = append(result, trimmed)
		}
	}
	return result
}

// loadDotEnvIfPresent parses simple KEY=VALUE lines without overwriting real OS environment variables.
func loadDotEnvIfPresent(paths ...string) error {
	for _, path := range paths {
		file, err := os.Open(path)
		if err != nil {
			if errors.Is(err, os.ErrNotExist) {
				continue
			}
			return fmt.Errorf("open %s: %w", path, err)
		}

		scanner := bufio.NewScanner(file)
		for scanner.Scan() {
			line := strings.TrimSpace(scanner.Text())
			if line == "" || strings.HasPrefix(line, "#") {
				continue
			}
			key, value, found := strings.Cut(line, "=")
			if !found {
				continue
			}
			key = strings.TrimSpace(key)
			value = strings.Trim(strings.TrimSpace(value), `"'`)
			if key != "" && os.Getenv(key) == "" {
				_ = os.Setenv(key, value)
			}
		}

		scanErr := scanner.Err()
		_ = file.Close()
		if scanErr != nil {
			return fmt.Errorf("read %s: %w", path, scanErr)
		}
		return nil
	}
	return nil
}
